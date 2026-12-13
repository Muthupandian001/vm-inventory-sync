import axios, { AxiosInstance } from "axios";
import { config } from "../config/env";
import { NormalizedVM } from "../types/vm.types";

export interface NetBoxVMRecord {
  id: number;
  name: string;
  status: { value: string; label: string };
  vcpus: number | null;
  memory: number | null;
  disk: number | null;
  comments: string;
  tags: Array<{ id: number; name: string; slug: string }>;
  cluster?: { id: number; name: string } | null;
}

export class NetBoxClient {
  private http: AxiosInstance;
  private clusterTypeId: number | null = null;
  private clusterCache = new Map<string, number>();
  private tagCache = new Map<string, number>();

  constructor() {
    this.http = axios.create({
      baseURL: `${config.netboxUrl}/api`,
      headers: {
        Authorization: `Bearer ${config.netboxToken}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      timeout: 10000
    });
  }

  private slugify(text: string): string {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);
  }

  async ensureClusterType(): Promise<number> {
    if (this.clusterTypeId) return this.clusterTypeId;

    const slug = "multi-cloud-hypervisor";
    const existing = await this.http.get(`/virtualization/cluster-types/?slug=${slug}`);
    if (existing.data.count > 0) {
      this.clusterTypeId = existing.data.results[0].id;
      return this.clusterTypeId!;
    }

    const created = await this.http.post("/virtualization/cluster-types/", {
      name: "Multi-Cloud & Hypervisor",
      slug
    });
    this.clusterTypeId = created.data.id;
    return this.clusterTypeId!;
  }

  async ensureCluster(clusterName: string): Promise<number> {
    if (this.clusterCache.has(clusterName)) {
      return this.clusterCache.get(clusterName)!;
    }

    const existing = await this.http.get(`/virtualization/clusters/?name=${encodeURIComponent(clusterName)}`);
    if (existing.data.count > 0) {
      const id = existing.data.results[0].id;
      this.clusterCache.set(clusterName, id);
      return id;
    }

    const typeId = await this.ensureClusterType();
    const created = await this.http.post("/virtualization/clusters/", {
      name: clusterName,
      type: typeId,
      status: "active"
    });
    this.clusterCache.set(clusterName, created.data.id);
    return created.data.id;
  }

  async ensureTags(tagNames: string[]): Promise<number[]> {
    const ids: number[] = [];
    for (const rawName of tagNames) {
      const slug = this.slugify(rawName);
      if (!slug) continue;

      if (this.tagCache.has(slug)) {
        ids.push(this.tagCache.get(slug)!);
        continue;
      }

      const existing = await this.http.get(`/extras/tags/?slug=${slug}`);
      if (existing.data.count > 0) {
        const id = existing.data.results[0].id;
        this.tagCache.set(slug, id);
        ids.push(id);
      } else {
        const created = await this.http.post("/extras/tags/", {
          name: rawName,
          slug,
          color: "2196f3"
        });
        this.tagCache.set(slug, created.data.id);
        ids.push(created.data.id);
      }
    }
    return ids;
  }

async getAllManagedVMs(): Promise<NetBoxVMRecord[]> {
    const [managedTagId] = await this.ensureTags(["managed-by-vm-sync"]);
    if (!managedTagId) return [];

    const res = await this.http.get(
      `/virtualization/virtual-machines/?tag_id=${managedTagId}&limit=500`
    );
    return res.data.results || [];
  }

  async createVM(vm: NormalizedVM): Promise<NetBoxVMRecord> {
    const clusterId = await this.ensureCluster(vm.clusterRegion);
    const tagIds = await this.ensureTags(["managed-by-vm-sync", ...vm.tags]);

    const metadataBlock = JSON.stringify({
      externalId: vm.externalId,
      platform: vm.platform,
      os: vm.os,
      owner: vm.owner,
      ips: vm.ips
    });

    const payload = {
      name: vm.hostname,
      status: vm.powerState,
      cluster: clusterId,
      vcpus: vm.vcpus,
      memory: vm.memoryMb,
      disk: vm.diskGb,
      tags: tagIds,
      comments: metadataBlock
    };

    const res = await this.http.post("/virtualization/virtual-machines/", payload);
    return res.data;
  }

  async updateVM(id: number, vm: NormalizedVM): Promise<NetBoxVMRecord> {
    const clusterId = await this.ensureCluster(vm.clusterRegion);
    const tagIds = await this.ensureTags(["managed-by-vm-sync", ...vm.tags]);

    const metadataBlock = JSON.stringify({
      externalId: vm.externalId,
      platform: vm.platform,
      os: vm.os,
      owner: vm.owner,
      ips: vm.ips
    });

    const payload = {
      name: vm.hostname,
      status: vm.powerState,
      cluster: clusterId,
      vcpus: vm.vcpus,
      memory: vm.memoryMb,
      disk: vm.diskGb,
      tags: tagIds,
      comments: metadataBlock
    };

    const res = await this.http.patch(`/virtualization/virtual-machines/${id}/`, payload);
    return res.data;
  }

  async markOrphanDecommissioned(existing: NetBoxVMRecord): Promise<void> {
    const existingTagNames = existing.tags.map((t) => t.name);
    const tagIds = await this.ensureTags([...existingTagNames, "orphaned-vm"]);

    await this.http.patch(`/virtualization/virtual-machines/${existing.id}/`, {
      status: "decommissioning",
      tags: tagIds
    });
  }

  async deleteVMById(vmId: number): Promise<void> {
    if (!Number.isInteger(vmId) || vmId <= 0) {
      throw new Error(`Invalid VM ID: ${vmId}`);
    }
    await this.http.delete(`/virtualization/virtual-machines/${vmId}/`);
  }

  async deleteAllManagedVMs(): Promise<number> {
    const existing = await this.getAllManagedVMs();
    if (existing.length === 0) {
      return 0;
    }

    // NetBox bulk DELETE accepts an array of { id } objects
    const payload = existing.map((vm) => ({ id: vm.id }));
    await this.http.delete("/virtualization/virtual-machines/", {
      data: payload,
    });

    return existing.length;
  }


}

