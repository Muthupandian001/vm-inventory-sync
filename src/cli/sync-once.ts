import { collectAndNormalizeAll } from "../collectors/registry";
import { SyncEngine } from "../sync/sync.engine";

async function main() {
  console.log("Running one-off multi-platform VM discovery and NetBox sync...");
  const vms = await collectAndNormalizeAll();
  const engine = new SyncEngine();
  const summary = await engine.reconcile("all", vms);
  console.log("Sync finished:", JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error("Sync failed:", err.message);
  process.exit(1);
});
