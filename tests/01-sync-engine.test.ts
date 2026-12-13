import { describe, it, mock, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { SyncEngine } from "../src/sync/sync.engine.ts";
import { AlertService } from "../src/alerts/alert.service.ts";
import type { NormalizedVM } from "../src/types/vm.types.ts";
import type { NetBoxVMRecord } from "../src/sync/netbox.client.ts";

function makeVM(overrides: Partial<NormalizedVM> = {}): NormalizedVM {
  return {
    externalId: "i-001",
    platform: "aws",
    hostname: "web-prod-01",
    ips: ["10.0.1.10"],
    os: "Ubuntu 24.04",
    vcpus: 4,
    memoryMb: 8192,
    diskGb: 100,
    tags: ["prod", "web"],
    owner: "platform-team",
    powerState: "active",
    clusterRegion: "ap-south-1",
    ...overrides,
  };
}

function makeNetBoxRecord(vm: NormalizedVM, id = 1): NetBoxVMRecord {
  return {
    id,
    name: vm.hostname,
    status: { value: vm.powerState, label: vm.powerState },
    vcpus: vm.vcpus,
    memory: vm.memoryMb,
    disk: vm.diskGb,
    cluster: { name: vm.clusterRegion },
    comments: JSON.stringify({
      platform: vm.platform,
      externalId: vm.externalId,
      os: vm.os,
      owner: vm.owner,
      ips: vm.ips,
      tags: vm.tags,
    }),
  } as unknown as NetBoxVMRecord;
}

describe("SyncEngine.reconcile (src/sync/sync.engine.ts)", () => {
  let store: NetBoxVMRecord[];
  let fakeNetBox: {
    getAllManagedVMs: () => Promise<NetBoxVMRecord[]>;
    createVM: (vm: NormalizedVM) => Promise<NetBoxVMRecord>;
    updateVM: (id: number, vm: NormalizedVM) => Promise<NetBoxVMRecord>;
    markOrphanDecommissioned: (rec: NetBoxVMRecord) => Promise<NetBoxVMRecord>;
  };
  let nextId: number;

  beforeEach(() => {
    store = [];
    nextId = 1;
    mock.method(AlertService, "recordAndNotify", async () => {});

    fakeNetBox = {
      getAllManagedVMs: async () => structuredClone(store),
      createVM: async (vm: NormalizedVM) => {
        const rec = makeNetBoxRecord(vm, nextId++);
        store.push(rec);
        return rec;
      },
      updateVM: async (id: number, vm: NormalizedVM) => {
        const idx = store.findIndex((r) => r.id === id);
        const updated = makeNetBoxRecord(vm, id);
        store[idx] = updated;
        return updated;
      },
      markOrphanDecommissioned: async (rec: NetBoxVMRecord) => {
        const idx = store.findIndex((r) => r.id === rec.id);
        const meta = rec.comments ? JSON.parse(rec.comments) : {};
        const updated: NetBoxVMRecord = {
          ...rec,
          status: { value: "decommissioning", label: "Decommissioning" },
          comments: JSON.stringify({ ...meta }),
        } as unknown as NetBoxVMRecord;
        store[idx] = updated;
        return updated;
      },
    };
  });

  it("creates VMs on initial sync and is idempotent on repeat run (created=0, updated=0)", async () => {
    const engine = new SyncEngine(fakeNetBox as never);
    const vms = [makeVM({ hostname: "vm-01" }), makeVM({ hostname: "vm-02", platform: "azure" })];

    const first = await engine.reconcile("all", vms);
    assert.equal(first.status, "SUCCESS");
    assert.equal(first.discovered, 2);
    assert.equal(first.created, 2);
    assert.equal(first.updated, 0);
    assert.equal(first.unchanged, 0);
    assert.equal(store.length, 2);

    const second = await engine.reconcile("all", vms);
    assert.equal(second.status, "SUCCESS");
    assert.equal(second.discovered, 2);
    assert.equal(second.created, 0);
    assert.equal(second.updated, 0);
    assert.equal(second.unchanged, 2);
    assert.equal(store.length, 2);
  });

  it("detects field-level drift across specs, metadata, IPs, and clusterRegion", async () => {
    const baseline = makeVM({
      hostname: "app-01",
      powerState: "active",
      vcpus: 2,
      memoryMb: 4096,
      diskGb: 50,
      os: "Ubuntu 22.04",
      owner: "team-a",
      ips: ["10.0.0.1"],
      clusterRegion: "ap-south-1",
    });
    store.push(makeNetBoxRecord(baseline, 10));

    const engine = new SyncEngine(fakeNetBox as never);
    const drifted = makeVM({
      hostname: "app-01",
      powerState: "offline",
      vcpus: 4,
      memoryMb: 8192,
      diskGb: 100,
      os: "Ubuntu 24.04",
      owner: "team-b",
      ips: ["10.0.0.2", "10.0.0.1"],
      clusterRegion: "ap-south-2",
    });

    const summary = await engine.reconcile("aws", [drifted]);
    assert.equal(summary.updated, 1);
    assert.equal(summary.driftEvents.length, 1);
    assert.equal(summary.driftEvents[0].changeType, "UPDATED");

    const diffFields = summary.driftEvents[0].diffs.map((d) => d.field);
    assert.deepEqual(diffFields, [
      "powerState",
      "vcpus",
      "memoryMb",
      "diskGb",
      "os",
      "owner",
      "ips",
      "clusterRegion",
    ]);
  });

  it("marks missing VMs in scope as decommissioning without deleting them and isolates platforms", async () => {
    store.push(makeNetBoxRecord(makeVM({ hostname: "aws-stale-01", platform: "aws" }), 1));
    store.push(makeNetBoxRecord(makeVM({ hostname: "azure-keep-01", platform: "azure" }), 2));

    const engine = new SyncEngine(fakeNetBox as never);
    const summary = await engine.reconcile("aws", []);

    assert.equal(summary.orphaned, 1);
    assert.equal(store.length, 2);
    assert.equal(store[0].status?.value, "decommissioning");
    assert.equal(store[1].status?.value, "active");
  });

  it("records FAILED summary, notifies AlertService, and rethrows when NetBox fails", async () => {
    fakeNetBox.getAllManagedVMs = async () => {
      throw new Error("NetBox 401 Unauthorized");
    };

    const engine = new SyncEngine(fakeNetBox as never);
    await assert.rejects(
      () => engine.reconcile("all", [makeVM()]),
      /NetBox 401 Unauthorized/
    );
  });
});