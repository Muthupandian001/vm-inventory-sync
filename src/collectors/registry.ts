import { IVMCollector } from "./collector.interface";
import { AwsCollector } from "./aws.collector";
import { AzureCollector } from "./azure.collector";
import { GcpCollector } from "./gcp.collector";
import { ProxmoxCollector } from "./proxmox.collector";
import { VmwareCollector } from "./vmware.collector";
import { NormalizedVM, SourcePlatform } from "../types/vm.types";
import { VMNormalizer } from "../normalizer/vm.normalizer";

export const collectors: IVMCollector[] = [
  new AwsCollector(),
  new AzureCollector(),
  new GcpCollector(),
  new ProxmoxCollector(),
  new VmwareCollector()
];

export async function collectAndNormalizeAll(targetPlatform?: SourcePlatform): Promise<NormalizedVM[]> {
  const selected = targetPlatform
    ? collectors.filter((c) => c.platform === targetPlatform)
    : collectors;

  const allNormalized: NormalizedVM[] = [];

  for (const collector of selected) {
    const rawItems = await collector.collect();
    const normalized = VMNormalizer.normalizeBatch(collector.platform, rawItems);
    allNormalized.push(...normalized);
  }

  return allNormalized;
}
