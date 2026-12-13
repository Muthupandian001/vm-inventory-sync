import { Queue } from "bullmq";
import { config } from "../config/env";
import { SourcePlatform } from "../types/vm.types";

export const DISCOVERY_QUEUE_NAME = "vm-discovery-jobs";

export const redisConnection = {
  host: config.redisHost,
  port: config.redisPort,
  maxRetriesPerRequest: null
};

export const discoveryQueue = new Queue(DISCOVERY_QUEUE_NAME, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 2000
    },
    removeOnComplete: 100,
    removeOnFail: 100
  }
});

export async function enqueueDiscoveryJob(platform?: SourcePlatform): Promise<string> {
  const job = await discoveryQueue.add("sync-vms", { platform: platform || "all" });
  return job.id || "queued";
}
