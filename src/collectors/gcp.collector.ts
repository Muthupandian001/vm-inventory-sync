import fs from "fs/promises";
import path from "path";
import { IVMCollector } from "./collector.interface";

export class GcpCollector implements IVMCollector {
  readonly platform = "gcp" as const;

  async collect(): Promise<unknown[]> {
    // Prototype uses mock fixture; replace with @google-cloud/compute InstancesClient in live mode
    const filePath = path.resolve(process.cwd(), "mocks/gcp-compute.json");
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  }
}
