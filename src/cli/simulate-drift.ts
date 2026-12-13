import { collectAndNormalizeAll } from "../collectors/registry";
import { SyncEngine } from "../sync/sync.engine";

async function main() {
  const engine = new SyncEngine();

  console.log("=== Step 1: Initial Baseline Sync ===");
  const baseline = await collectAndNormalizeAll();
  await engine.reconcile("all", baseline);

  console.log("\n=== Step 2: Simulating Configuration Drift & Orphaned VM ===");
  const mutated = baseline
    // Remove one VM (aws-staging-worker-01) to trigger orphan/decommission detection
    .filter((vm) => vm.hostname !== "aws-staging-worker-01")
    .map((vm) => {
      // Simulate vertical scaling & IP drift on aws-prod-api-01
      if (vm.hostname === "aws-prod-api-01") {
        return {
          ...vm,
          vcpus: 4,
          memoryMb: 16384,
          ips: [...vm.ips, "10.10.1.99"]
        };
      }
      // Simulate power state drift on pve-k8s-master-01
      if (vm.hostname === "pve-k8s-master-01") {
        return {
          ...vm,
          powerState: "offline" as const
        };
      }
      return vm;
    });

  // Add a newly provisioned VM
  mutated.push({
    externalId: "aws:i-0999888777666555",
    platform: "aws",
    hostname: "aws-new-cache-01",
    ips: ["10.10.3.50"],
    os: "Ubuntu 24.04 LTS",
    vcpus: 2,
    memoryMb: 4096,
    diskGb: 40,
    tags: ["platform:aws", "role:redis"],
    owner: "platform-team",
    powerState: "active",
    clusterRegion: "aws-ap-south-1a"
  });

  const driftSummary = await engine.reconcile("all", mutated);
  console.log("\nDrift Simulation Complete. Summary:");
  console.log(JSON.stringify(driftSummary, null, 2));
}

main().catch((err) => {
  console.error("Drift simulation failed:", err.message);
  process.exit(1);
});
