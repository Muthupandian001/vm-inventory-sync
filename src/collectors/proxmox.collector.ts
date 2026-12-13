import fs from "fs/promises";
import path from "path";
import { IVMCollector } from "./collector.interface";

export class ProxmoxCollector implements IVMCollector {
  readonly platform = "proxmox" as const;

  async collect(): Promise<unknown[]> {
    // Prototype uses mock fixture; replace with Proxmox VE REST API (/api2/json/nodes/{node}/qemu)
    const filePath = path.resolve(process.cwd(), "mocks/proxmox-nodes.json");
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  }
}
