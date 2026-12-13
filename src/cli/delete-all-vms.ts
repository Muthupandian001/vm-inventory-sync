import { NetBoxClient } from "../sync/netbox.client";

async function main() {
  if (!process.argv.includes("--confirm")) {
    console.error("Safety guard: pass --confirm to delete all managed VMs.");
    console.error("Example: npx tsx src/cli/delete-all-vms.ts --confirm");
    process.exit(1);
  }

  const client = new NetBoxClient();
  const deletedCount = await client.deleteAllManagedVMs();
  console.log(`Deleted ${deletedCount} managed VM(s) from NetBox.`);
}

main().catch((err) => {
  console.error("Failed to delete all VMs:", err?.response?.data ?? err.message);
  process.exit(1);
});