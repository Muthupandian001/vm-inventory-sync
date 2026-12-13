import fs from "fs/promises";
import path from "path";
import { IVMCollector } from "./collector.interface";

export class VmwareCollector implements IVMCollector {
  readonly platform = "vmware" as const;

  async collect(): Promise<unknown[]> {
    // Prototype uses mock fixture; replace with vSphere Automation REST API (/api/vcenter/vm)
    const filePath = path.resolve(process.cwd(), "mocks/vmware-vsphere.json");
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  }
}
