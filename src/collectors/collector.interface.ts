import { SourcePlatform } from "../types/vm.types";

export interface IVMCollector {
  readonly platform: SourcePlatform;
  collect(): Promise<unknown[]>;
}
