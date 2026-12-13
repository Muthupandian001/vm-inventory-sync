export type SourcePlatform = "aws" | "azure" | "gcp" | "proxmox" | "vmware";

// Maps cleanly to NetBox VirtualMachine status choices
export type NetBoxVMStatus = "active" | "offline" | "staged" | "decommissioning";

export interface NormalizedVM {
  externalId: string;
  platform: SourcePlatform;
  hostname: string;
  ips: string[];
  os: string;
  vcpus: number;
  memoryMb: number;
  diskGb: number;
  tags: string[];
  owner: string;
  powerState: NetBoxVMStatus;
  clusterRegion: string;
}

export interface FieldDiff {
  field: string;
  previous: unknown;
  current: unknown;
}

export interface DriftEvent {
  timestamp: string;
  platform: SourcePlatform;
  hostname: string;
  externalId: string;
  changeType: "CREATED" | "UPDATED" | "ORPHANED_DECOMMISSIONED";
  diffs: FieldDiff[];
}

export interface SyncSummary {
  runId: string;
  timestamp: string;
  platform: SourcePlatform | "all";
  status: "SUCCESS" | "FAILED";
  discovered: number;
  created: number;
  updated: number;
  unchanged: number;
  orphaned: number;
  driftEvents: DriftEvent[];
  errorMessage?: string;
}
