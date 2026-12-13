import { NetBoxVMStatus, NormalizedVM, SourcePlatform } from "../types/vm.types";

export class VMNormalizer {
  static normalizeBatch(platform: SourcePlatform, rawItems: any[]): NormalizedVM[] {
    return rawItems.map((item) => this.normalize(platform, item));
  }

  static normalize(platform: SourcePlatform, raw: any): NormalizedVM {
    switch (platform) {
      case "aws":
        return this.fromAws(raw);
      case "azure":
        return this.fromAzure(raw);
      case "gcp":
        return this.fromGcp(raw);
      case "proxmox":
        return this.fromProxmox(raw);
      case "vmware":
        return this.fromVmware(raw);
      default:
        throw new Error(`Unsupported platform: ${platform}`);
    }
  }

  private static mapPowerState(rawState: string): NetBoxVMStatus {
    const state = (rawState || "").toLowerCase();
    if (state.includes("running") || state === "powered_on") return "active";
    if (state.includes("stopped") || state.includes("deallocated") || state === "powered_off") return "offline";
    if (state.includes("terminated") || state.includes("deleted")) return "decommissioning";
    return "staged";
  }

  private static fromAws(raw: any): NormalizedVM {
    const tagList: Array<{ Key: string; Value: string }> = raw.Tags || [];
    const nameTag = tagList.find((t) => t.Key.toLowerCase() === "name")?.Value;
    const ownerTag = tagList.find((t) => t.Key.toLowerCase() === "owner")?.Value || "unassigned";
    const tags = tagList
      .filter((t) => !["name", "owner"].includes(t.Key.toLowerCase()))
      .map((t) => `${t.Key}:${t.Value}`.toLowerCase());

    const ips = [raw.PrivateIpAddress, raw.PublicIpAddress].filter(Boolean);
    const cores = raw.CpuOptions?.CoreCount || 2;
    const threads = raw.CpuOptions?.ThreadsPerCore || 1;

    return {
      externalId: `aws:${raw.InstanceId}`,
      platform: "aws",
      hostname: nameTag || raw.InstanceId,
      ips,
      os: raw.PlatformDetails || "Linux",
      vcpus: cores * threads,
      memoryMb: raw.MemoryMb || 4096,
      diskGb: raw.DiskGb || 50,
      tags: Array.from(new Set(["platform:aws", ...tags])),
      owner: ownerTag,
      powerState: this.mapPowerState(raw.State?.Name),
      clusterRegion: `aws-${raw.Placement?.AvailabilityZone || "ap-south-1"}`
    };
  }

  private static fromAzure(raw: any): NormalizedVM {
    const tagObj: Record<string, string> = raw.tags || {};
    const owner = tagObj.owner || "unassigned";
    const tags = Object.entries(tagObj)
      .filter(([k]) => k.toLowerCase() !== "owner")
      .map(([k, v]) => `${k}:${v}`.toLowerCase());

    const ips = [raw.privateIp, raw.publicIp].filter(Boolean);

    return {
      externalId: `azure:${raw.name}`,
      platform: "azure",
      hostname: raw.name,
      ips,
      os: raw.osName || "Linux",
      vcpus: raw.vcpus || 2,
      memoryMb: raw.memoryMb || 4096,
      diskGb: raw.diskGb || 64,
      tags: Array.from(new Set(["platform:azure", ...tags])),
      owner,
      powerState: this.mapPowerState(raw.powerState),
      clusterRegion: `azure-${raw.location || "centralindia"}`
    };
  }

  private static fromGcp(raw: any): NormalizedVM {
    const labels: Record<string, string> = raw.labels || {};
    const owner = labels.owner || "unassigned";
    const tags = Object.entries(labels)
      .filter(([k]) => k.toLowerCase() !== "owner")
      .map(([k, v]) => `${k}:${v}`.toLowerCase());

    const ips: string[] = [];
    for (const nic of raw.networkInterfaces || []) {
      if (nic.networkIP) ips.push(nic.networkIP);
      for (const ac of nic.accessConfigs || []) {
        if (ac.natIP) ips.push(ac.natIP);
      }
    }

    const zoneParts = (raw.zone || "asia-south1-a").split("/");
    const zoneName = zoneParts[zoneParts.length - 1];

    return {
      externalId: `gcp:${raw.id}`,
      platform: "gcp",
      hostname: raw.name,
      ips,
      os: raw.os || "Debian",
      vcpus: raw.vcpus || 2,
      memoryMb: raw.memoryMb || 4096,
      diskGb: raw.diskGb || 100,
      tags: Array.from(new Set(["platform:gcp", ...tags])),
      owner,
      powerState: this.mapPowerState(raw.status),
      clusterRegion: `gcp-${zoneName}`
    };
  }

  private static fromProxmox(raw: any): NormalizedVM {
    const rawTags = typeof raw.tags === "string"
      ? raw.tags.split(";").map((t: string) => t.trim().toLowerCase()).filter(Boolean)
      : [];

    return {
      externalId: `proxmox:${raw.node}:${raw.vmid}`,
      platform: "proxmox",
      hostname: raw.name,
      ips: raw.ips || [],
      os: raw.ostype || "Linux",
      vcpus: raw.cpus || 2,
      memoryMb: Math.round((raw.maxmem || 4294967296) / (1024 * 1024)),
      diskGb: Math.round((raw.maxdisk || 53687091200) / (1024 * 1024 * 1024)),
      tags: Array.from(new Set(["platform:proxmox", ...rawTags])),
      owner: raw.owner || "infra-ops",
      powerState: this.mapPowerState(raw.status),
      clusterRegion: `proxmox-${raw.node || "pve-default"}`
    };
  }

  private static fromVmware(raw: any): NormalizedVM {
    const tags = (raw.tags || []).map((t: string) => t.toLowerCase());

    return {
      externalId: `vmware:${raw.vm}`,
      platform: "vmware",
      hostname: raw.name,
      ips: raw.ips || [],
      os: raw.guest_OS || "Other",
      vcpus: raw.cpu?.count || 2,
      memoryMb: raw.memory?.size_MiB || 4096,
      diskGb: raw.disk_gb || 100,
      tags: Array.from(new Set(["platform:vmware", ...tags])),
      owner: raw.owner || "enterprise-apps",
      powerState: this.mapPowerState(raw.power_state),
      clusterRegion: `vmware-${raw.cluster || "default-cluster"}`
    };
  }
}
