import { Worker, Job } from "bullmq";
import { DISCOVERY_QUEUE_NAME, redisConnection } from "./discovery.queue";
import { collectAndNormalizeAll } from "../collectors/registry";
import { SyncEngine } from "../sync/sync.engine";
import { SourcePlatform } from "../types/vm.types";

export function startDiscoveryWorker(): Worker {
  const syncEngine = new SyncEngine();

  const worker = new Worker(
    DISCOVERY_QUEUE_NAME,
    async (job: Job) => {
      const platform = job.data?.platform as SourcePlatform | "all" | undefined;
      const target = platform && platform !== "all" ? platform : undefined;

      console.log(`[WORKER] Processing job ${job.id} for platform=${platform || "all"}`);
      const normalizedVMs = await collectAndNormalizeAll(target);
      return await syncEngine.reconcile(platform || "all", normalizedVMs);
    },
    { connection: redisConnection }
  );

  worker.on("failed", (job, err) => {
    console.error(`[WORKER] Job ${job?.id} failed:`, err.message);
  });

  return worker;
}
