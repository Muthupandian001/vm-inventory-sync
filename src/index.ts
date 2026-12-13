import express from "express";
import cron from "node-cron";
import { config } from "./config/env";
import { enqueueDiscoveryJob } from "./queue/discovery.queue";
import { startDiscoveryWorker } from "./queue/discovery.worker";
import { AlertService } from "./alerts/alert.service";
import { collectAndNormalizeAll } from "./collectors/registry";
import { SyncEngine } from "./sync/sync.engine";

const app = express();
app.use(express.json());

// Start BullMQ worker
startDiscoveryWorker();

// Schedule periodic multi-platform VM discovery
cron.schedule(config.cronSchedule, async () => {
  console.log(`[CRON] Triggering scheduled VM inventory discovery (${config.cronSchedule})`);
  await enqueueDiscoveryJob();
});

app.get("/health", (_req, res) => {
  res.json({
    status: "ok",
    netboxUrl: config.netboxUrl,
    cronSchedule: config.cronSchedule
  });
});

// Trigger immediate sync (supports ?mode=direct for synchronous demo runs or default BullMQ queue)
app.post("/api/sync/trigger", async (req, res) => {
  try {
    if (req.query.mode === "direct") {
      const vms = await collectAndNormalizeAll();
      const engine = new SyncEngine();
      const summary = await engine.reconcile("all", vms);
      return res.json(summary);
    }

    const jobId = await enqueueDiscoveryJob();
    return res.status(202).json({ message: "Discovery job enqueued", jobId });
  } catch (error: any) {
    return res.status(500).json({ error: error.message });
  }
});

app.get("/api/audit", (_req, res) => {
  res.json(AlertService.getRecentSummaries());
});

app.get("/api/drift", (_req, res) => {
  res.json(AlertService.getRecentDrifts());
});

app.listen(config.port, () => {
  console.log(`VM Inventory Management Service listening on http://localhost:${config.port}`);
});
