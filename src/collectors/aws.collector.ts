import fs from "fs/promises";
import path from "path";
import { IVMCollector } from "./collector.interface";

export class AwsCollector implements IVMCollector {
  readonly platform = "aws" as const;

  async collect(): Promise<unknown[]> {
    // Prototype uses mock fixture; replace with @aws-sdk/client-ec2 DescribeInstancesCommand in live mode
    const filePath = path.resolve(process.cwd(), "mocks/aws-ec2.json");
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw);
  }
}
