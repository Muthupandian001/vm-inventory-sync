import { NetBoxClient } from "../sync/netbox.client";

async function main() {
  const vmId = Number(process.argv[2]);
  if (!vmId) {
    console.error("Usage: npx tsx src/cli/delete-vm.ts <vmId>");
    process.exit(1);
  }

  const client = new NetBoxClient();
  await client.deleteVMById(vmId);
  console.log(`Deleted NetBox VM id=${vmId}`);
}

main().catch((err) => {
  console.error("Failed to delete VM:", err?.response?.data ?? err.message);
  process.exit(1);
});