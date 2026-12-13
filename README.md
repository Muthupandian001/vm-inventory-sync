# Multi-Platform VM Inventory Management & NetBox Sync (`vm-inventory-sync`)

An automated, idempotent virtual machine discovery, reconciliation, drift-detection, and alerting service built with **TypeScript** and **Node.js**, using **NetBox** as the Single Source of Truth (SSoT).

---

## Overview

`vm-inventory-sync` collects VM inventory data across supported infrastructure platforms, normalizes records into a canonical structure, and reconciles them against NetBox via its REST API. It tracks configuration drift at the field level, transitions disappeared VMs to a `decommissioning` state instead of deleting them outright, and dispatches structured HTML and plain-text alerts through `nodemailer` to a local SMTP/Mailpit instance.

### Key Capabilities
* **Canonical VM Normalization:** Standardizes hostname, platform, external ID, power state, vCPUs, memory, disk, OS, owner, IP addresses, and cluster/region metadata.
* **Idempotent Reconciliation:** Creates missing VMs, updates changed attributes, and leaves unchanged VMs untouched across repeated sync runs.
* **Drift & Orphan Management:** Computes field-level diffs (`powerState`, `vcpus`, `memoryMb`, `diskGb`, `os`, `owner`, `ips`, `clusterRegion`) and marks unreferenced managed VMs as `decommissioning` within the active platform scope.
* **Structured Email Alerting:** Sends summary metrics and drift/orphan tables via SMTP (`nodemailer`) to Mailpit, supporting severity levels (`[INFO]`, `[DRIFT]`, `[CRITICAL]`) and environment toggles (`ALERTS_ENABLED`, `ALERT_ON_NO_CHANGE`).

---

## Architecture

```text
+-------------------------------------------------------------------+
|                   Multi-Platform VM Sources                       |
|   [ AWS EC2 ]   [ Azure VMs ]   [ GCP ]   [ Proxmox ]   [ VMware ]|
+---------------------------------+---------------------------------+
                                  |
                                  v
+-------------------------------------------------------------------+
|               Discovery & Normalization Layer                     |
|  - Gathers raw VM records from target platforms                   |
|  - Normalizes fields into NormalizedVM records                    |
+---------------------------------+---------------------------------+
                                  |
                                  v
+---------------------------------+---------------------------------+
|               Idempotent Sync & Drift Engine                      |
|  - Fetches existing managed VMs from NetBox REST API              |
|  - Creates new VMs / updates drifted fields                       |
|  - Marks missing VMs as `decommissioning` (orphan handling)       |
+----------------+---------------------------------+----------------+
                 |                                 |
                 v                                 v
+---------------------------------+   +-----------------------------+
|     NetBox 4.7.7 (SSoT)         |   |      Alerting Pipeline      |
|  - Virtual Machines & Clusters  |   |  - AlertService             |
|  - Backed by PostgreSQL & Redis |   |  - HTML Table + Plain Text  |
|  - Inspected via Adminer        |   |  - Nodemailer -> Mailpit    |
+---------------------------------+   +-----------------------------+
```

---

## Local Infrastructure & Ports

The Docker Compose stack orchestrates the backing services needed for local development and testing:

| Service | Local Address / URL | Role |
| :--- | :--- | :--- |
| **NetBox** | `http://localhost:8000` | CMDB / Single Source of Truth and REST API |
| **PostgreSQL** | Internal Docker network | Primary database for NetBox |
| **Redis** | Internal Docker network | Caching and background task broker for NetBox |
| **Adminer** | `http://localhost:8081` | Web UI for inspecting database tables |
| **Mailpit Web UI** | `http://localhost:8025` | Web inbox for inspecting HTML & text alert emails |
| **Mailpit SMTP** | `localhost:1025` | Local SMTP server for `nodemailer` |

---

## Project Structure

```text
vm-inventory-sync/
├── src/
│   ├── alerts/
│   │   ├── alert.service.ts     # Centralized alert recording & notification dispatch
│   │   └── email.alerter.ts     # Nodemailer HTML table & plain-text email sender
│   ├── cli/
│   │   └── sync-once.ts         # CLI entry point for one-off sync runs
│   ├── sync/
│   │   ├── netbox.client.ts     # NetBox REST API client
│   │   └── sync.engine.ts       # Reconciliation, diff calculation & orphan logic
│   └── types/
│       └── vm.types.ts          # NormalizedVM, DriftEvent, FieldDiff & SyncSummary types
├── .env                         # Local runtime & alerting configuration
├── docker-compose.yml           # Infrastructure stack definition
├── package.json                 # Scripts and dependencies
└── README.md
```

---

## Setup & Configuration

### 1. Start the Docker Stack
From the project root (`~/Muthu/own/task/vm-inventory-sync`):

```bash
docker compose up -d
```

Check container status:

```bash
docker compose ps
```

### 2. Configure a NetBox API Token
1. Open NetBox at `http://localhost:8000` and sign in.
2. Create an API token with read/write permissions for virtualization objects.
3. Copy the token into your `.env` file.

### 3. Configure `.env`
Add or verify the following variables in `.env`:

```env
# NetBox API
NETBOX_URL=http://localhost:8000
NETBOX_API_TOKEN=your_netbox_api_token

# SMTP / Mailpit
SMTP_HOST=localhost
SMTP_PORT=1025
ALERT_FROM="VM Inventory Sync <vm-sync@localhost>"
ALERT_TO="infra-alerts@localhost"

# Alerting Behavior
ALERTS_ENABLED=true
ALERT_ON_NO_CHANGE=false
```

### 4. Install Dependencies
```bash
npm install
```

---

## Running & Testing Workflows

### Start Scheduled Sync / Worker Mode
```bash
npm run dev
```

### Run a One-Off Sync (Idempotency & No-Change Check)
```bash
npm run sync:once
```
* On the first run against a fresh NetBox instance, missing VMs are created.
* On subsequent runs with matching state, `Created=0`, `Updated=0`, and `Orphaned=0`.
* No email is sent on a clean no-change run unless `ALERT_ON_NO_CHANGE=true` is set in `.env` (which sends an `[INFO]` summary email).

### Simulate Drift & Orphan Decommissioning
```bash
npm run demo:drift
```
* Updates drifted VM fields in NetBox and records field diffs (`previous => current`).
* Transitions missing VMs to `decommissioning`.
* Sends a `[DRIFT]` email containing summary metrics and a drift/orphan HTML table to Mailpit (`http://localhost:8025`).

### Test Failure Alerting
1. Set an invalid value for `NETBOX_API_TOKEN` in `.env`.
2. Run `npm run sync:once`.
3. Open Mailpit (`http://localhost:8025`) to verify the `[CRITICAL]` alert email with `Status: FAILED` and the error output.
4. Restore the valid `NETBOX_API_TOKEN` in `.env`.

---

## Notes & Next Steps
* **Live Connectors:** Replace simulated platform collectors with live cloud/hypervisor SDKs or APIs as needed.
* **NetBox IPAM:** Extend NetBox writes from metadata comments to dedicated `virtualization/interfaces` and `ipam/ip-addresses` objects if required.
* **Automated Tests:** Add unit tests covering `computeDiffs`, idempotent creation/updates, and platform-scoped orphan detection.


---

## Architecture diagram

```mermaid
flowchart LR
    subgraph Sources["1. VM Discovery Layer (Pluggable Collectors)"]
        direction TB
        AWS["AWS Collector\n(Mock / SDK)"]
        AZ["Azure Collector\n(Mock / SDK)"]
        GCP["GCP Collector\n(Mock / SDK)"]
        PVE["Proxmox / VMware\nCollectors"]
    end

    subgraph Core["2. Sync & Reconciliation Service (Node.js / TypeScript)"]
        direction TB
        NORM["VM Normalizer\n(Canonical NormalizedVM Schema)"]
        ENGINE["SyncEngine\n- Idempotent Create/Update\n- Field-Level Drift Diff\n- Orphan Decommissioning"]
        ALERT["AlertService + EmailAlerter\n([INFO] / [DRIFT] / [CRITICAL])"]
        CLI["CLI & Admin Commands\n(sync-once, simulate-drift,\nvm:list, vm:delete, vm:delete-all)"]
    end

    subgraph Infra["3. Local Infrastructure (Docker Compose)"]
        direction TB
        NB["NetBox 4.7.7\n(REST API + Web UI :8000)"]
        PG[("PostgreSQL\n(Inventory State)")]
        RD[("Redis\n(Cache / Queue)")]
        MP["Mailpit\n(SMTP :1025 / Web UI :8025)"]
    end

    AWS & AZ & GCP & PVE --> NORM
    CLI --> ENGINE
    NORM --> ENGINE
    ENGINE <-->|"GET / POST / PATCH / DELETE\n/api/virtualization/..."| NB
    NB <--> PG
    NB <--> RD
    ENGINE --> ALERT
    ALERT -->|"SMTP (Nodemailer)"| MP
```