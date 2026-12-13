# Demo Walkthrough & Feature Summary (`vm-inventory-sync`)

This guide provides a structured walkthrough for demonstrating the **VM Inventory Management Tool** (`vm-inventory-sync`) against local **NetBox 4.7.7** and **Mailpit** instances, followed by a summary of key implemented features and architectural highlights.

---

## 1. Pre-Demo Checklist (2 Minutes)

Before starting the demo, ensure:

1. Docker containers are running (`docker compose up -d`), and NetBox is reachable at `http://localhost:8000` and Mailpit at `http://localhost:8025`.
2. `.env` is configured with a valid `NETBOX_TOKEN`, `SMTP_HOST=localhost`, `SMTP_PORT=1025`, and `ALERTS_ENABLED=true`.
3. Optionally start with a clean NetBox VM slate:
   ```bash
   npm run vm:delete-all -- --confirm
   npm run vm:list
   ```

---

## 2. Step-by-Step Live Demo Script

### Step 1: Run Automated Unit & Alert Tests
Show deterministic verification of core reconciliation and alerting logic:
```bash
npm test
```
* **What to point out:** All 9 tests run via `node:test` and `tsx`, validating `SyncEngine` reconciliation behavior and alert formatting/routing without requiring external cloud credentials.

### Step 2: Initial Sync & NetBox Population
Run a single reconciliation pass:
```bash
npm run sync:once
npm run vm:list
```
* **What to point out:**
  * Discovered mock VMs are normalized into the canonical `NormalizedVM` schema and created in NetBox via the REST API.
  * Open **NetBox (`http://localhost:8000`) $\rightarrow$ Virtualization $\rightarrow$ Virtual Machines** to show created VMs, clusters, tags, and metadata.

### Step 3: Idempotency Check (No Duplicate Writes)
Run the exact same sync command a second time:
```bash
npm run sync:once
```
* **What to point out:** When discovered state matches NetBox state, `SyncEngine` avoids unnecessary creates/updates (`ALERT_ON_NO_CHANGE=false` keeps noise down).

### Step 4: Drift Detection & `[DRIFT]` Alerting
Run the drift simulation command:
```bash
npm run demo:drift
```
* **What to point out:**
  * `SyncEngine` computes field-level differences (`FieldDiff` / `DriftEvent`), updates drifted VM records in NetBox, and marks any omitted/orphaned VMs as `decommissioning` rather than hard-deleting inventory history.
  * Open **Mailpit (`http://localhost:8025`)** to inspect the `[DRIFT]` email notification showing changed attributes and status transitions.

### Step 5: Failure / Error Alerting (`[CRITICAL]`)
Temporarily set an invalid `NETBOX_TOKEN` in `.env`, run `npm run sync:once`, and then restore the valid token:
```bash
npm run sync:once
```
* **What to point out:** Failed runs surface clear errors and trigger a `[CRITICAL]` alert email in Mailpit (`Status: FAILED`) so operators catch broken integrations or auth issues immediately.

### Step 6: Inventory Cleanup via NetBox API
Demonstrate safe, API-driven cleanup (instead of manual SQL edits):
```bash
npm run vm:list
npm run vm:delete -- <vmId>
npm run vm:delete-all -- --confirm
npm run vm:list
```
* **What to point out:** Deleting via `NetBoxClient` uses NetBox's REST API so backing PostgreSQL records and relationships stay consistent, and `--confirm` protects bulk deletion.

---

## 3. Implemented Features & Engineering Highlights

* **Pluggable Collector Architecture (`src/collectors/`):** Isolates platform-specific discovery behind a common collector interface, allowing mock/simulated sources today and real cloud/hypervisor SDKs later without changing `SyncEngine`.
* **Canonical Normalization (`src/normalizer/`):** Maps heterogeneous VM attributes into a consistent `NormalizedVM` model prior to diffing and persistence.
* **Idempotent `SyncEngine` (`src/sync/sync.engine.ts`):** Handles create, no-op steady state, field-level drift updates, and non-destructive orphan `decommissioning`.
* **NetBox REST Integration & CLI Ops (`src/sync/netbox.client.ts`, `src/cli/`):** Encapsulates NetBox API calls (`getAllManagedVMs`, `deleteVMById`, `deleteAllManagedVMs`) exposed through `npm run vm:list`, `npm run vm:delete`, and `npm run vm:delete-all`.
* **Severity-Aware Alerting (`src/alerts/`):** Dispatches `[INFO]`, `[DRIFT]`, and `[CRITICAL]` notifications over SMTP (verified locally via Mailpit) with optional webhook support (`WEBHOOK_ALERT_URL`) and noise controls (`ALERTS_ENABLED`, `ALERT_ON_NO_CHANGE`).
* **Local Reproducible Stack (`docker-compose.yml`):** Packages NetBox 4.7.7, PostgreSQL, Redis, Adminer, and Mailpit for consistent local testing and demos.