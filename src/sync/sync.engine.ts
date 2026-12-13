import { DriftEvent, FieldDiff, NormalizedVM, SourcePlatform, SyncSummary } from "../types/vm.types";
import { NetBoxClient, NetBoxVMRecord } from "./netbox.client";
import { AlertService } from "../alerts/alert.service";

export class SyncEngine {
  private netbox: NetBoxClient;

  constructor(netboxClient = new NetBoxClient()) {
    this.netbox = netboxClient;
  }

  private parseStoredMetadata(record: NetBoxVMRecord): Record<string, any> {
    try {
      return record.comments ? JSON.parse(record.comments) : {};
    } catch(error: any) {
      console.error("parseStoredMetadata:", JSON.stringify(error?.response?.data, null, 2));
      return {};
    }
  }

  private computeDiffs(existing: NetBoxVMRecord, incoming: NormalizedVM): FieldDiff[] {
    const diffs: FieldDiff[] = [];
    const meta = this.parseStoredMetadata(existing);

    if (existing.status?.value !== incoming.powerState) {
      diffs.push({ field: "powerState", previous: existing.status?.value, current: incoming.powerState });
    }
    if ((existing.vcpus ?? 0) !== incoming.vcpus) {
      diffs.push({ field: "vcpus", previous: existing.vcpus, current: incoming.vcpus });
    }
    if ((existing.memory ?? 0) !== incoming.memoryMb) {
      diffs.push({ field: "memoryMb", previous: existing.memory, current: incoming.memoryMb });
    }
    if ((existing.disk ?? 0) !== incoming.diskGb) {
      diffs.push({ field: "diskGb", previous: existing.disk, current: incoming.diskGb });
    }
    if ((meta.os || "") !== incoming.os) {
      diffs.push({ field: "os", previous: meta.os || null, current: incoming.os });
    }
    if ((meta.owner || "") !== incoming.owner) {
      diffs.push({ field: "owner", previous: meta.owner || null, current: incoming.owner });
    }

    const prevIps = JSON.stringify([...(meta.ips || [])].sort());
    const nextIps = JSON.stringify([...incoming.ips].sort());
    if (prevIps !== nextIps) {
      diffs.push({ field: "ips", previous: meta.ips || [], current: incoming.ips });
    }

    if ((existing.cluster?.name || "") !== incoming.clusterRegion) {
      diffs.push({ field: "clusterRegion", previous: existing.cluster?.name || null, current: incoming.clusterRegion });
    }

    return diffs;
  }

  async reconcile(platform: SourcePlatform | "all", normalizedVMs: NormalizedVM[]): Promise<SyncSummary> {
    const runId = `sync-${Date.now()}`;
    const timestamp = new Date().toISOString();
    const driftEvents: DriftEvent[] = [];

    let created = 0;
    let updated = 0;
    let unchanged = 0;
    let orphaned = 0;

    try {
      const existingVMs = await this.netbox.getAllManagedVMs();
      const existingByName = new Map<string, NetBoxVMRecord>();
      for (const rec of existingVMs) {
        existingByName.set(rec.name, rec);
      }

      const seenHostnames = new Set<string>();

      // 1. Idempotent Create or Update
      for (const vm of normalizedVMs) {
        seenHostnames.add(vm.hostname);
        const existing = existingByName.get(vm.hostname);

        if (!existing) {
          await this.netbox.createVM(vm);
          created++;
          driftEvents.push({
            timestamp,
            platform: vm.platform,
            hostname: vm.hostname,
            externalId: vm.externalId,
            changeType: "CREATED",
            diffs: [{ field: "record", previous: null, current: vm }]
          });
        } else {
          const diffs = this.computeDiffs(existing, vm);
          if (diffs.length > 0) {
            await this.netbox.updateVM(existing.id, vm);
            updated++;
            driftEvents.push({
              timestamp,
              platform: vm.platform,
              hostname: vm.hostname,
              externalId: vm.externalId,
              changeType: "UPDATED",
              diffs
            });
          } else {
            unchanged++;
          }
        }
      }

      // 2. Orphan & Decommission Detection
      for (const existing of existingVMs) {
        const meta = this.parseStoredMetadata(existing);
        const recordPlatform = meta.platform as SourcePlatform | undefined;

        // Only evaluate orphans within the scope of platforms synced in this run
        if (platform !== "all" && recordPlatform !== platform) {
          continue;
        }

        if (!seenHostnames.has(existing.name) && existing.status?.value !== "decommissioning") {
          await this.netbox.markOrphanDecommissioned(existing);
          orphaned++;
          driftEvents.push({
            timestamp,
            platform: recordPlatform || "aws",
            hostname: existing.name,
            externalId: meta.externalId || existing.name,
            changeType: "ORPHANED_DECOMMISSIONED",
            diffs: [
              {
                field: "status",
                previous: existing.status?.value || "active",
                current: "decommissioning"
              }
            ]
          });
        }
      }

      const summary: SyncSummary = {
        runId,
        timestamp,
        platform,
        status: "SUCCESS",
        discovered: normalizedVMs.length,
        created,
        updated,
        unchanged,
        orphaned,
        driftEvents
      };

      await AlertService.recordAndNotify(summary);
      return summary;
    } catch (error: any) {
      console.error("NetBox error details:", JSON.stringify(error?.response?.data, null, 2));
      const failureSummary: SyncSummary = {
        runId,
        timestamp,
        platform,
        status: "FAILED",
        discovered: normalizedVMs.length,
        created,
        updated,
        unchanged,
        orphaned,
        driftEvents,
        errorMessage: error?.response?.data ? JSON.stringify(error.response.data) : error.message
      };

      await AlertService.recordAndNotify(failureSummary);
      throw error;
    }
  }
}
