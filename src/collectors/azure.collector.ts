import fs from "fs/promises";
import path from "path";
import { IVMCollector } from "./collector.interface";

export class AzureCollector implements IVMCollector {
  readonly platform = "azure" as const;

  async collect(): Promise<unknown[]> {
    // Prototype uses mock fixture; replace with @azure/arm-compute ComputeManagementClient in live mode
    const filePath = path.resolve(process.cwd(), "mocks/azure-vms.json");
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  }
}
