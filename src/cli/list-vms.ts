import { NetBoxClient } from "../sync/netbox.client";

async function main() {
  const client = new NetBoxClient();
  const vms = await client.getAllManagedVMs();

  console.log(`Total VMs in NetBox: ${vms.length}`);
  for (const vm of vms) {
    console.log(
      `id=${vm.id} | name=${vm.name} | status=${vm.status?.value ?? "unknown"} | vcpus=${vm.vcpus ?? "-"} | memory=${vm.memory ?? "-"}MB`
    );
  }
}

main().catch((err) => {
  console.error("Failed to list VMs:", err?.response?.data ?? err.message);
  process.exit(1);
});