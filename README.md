# Multi-Platform VM Inventory Management & NetBox Sync (`vm-inventory-sync`)

An automated, idempotent virtual machine discovery, reconciliation, drift-detection, and alerting service built with **TypeScript** and **Node.js**, using **NetBox 4.7.7** as the Single Source of Truth (SSoT).

---

## Overview

`vm-inventory-sync` collects VM inventory data across supported infrastructure platforms, normalizes records into a canonical schema, and reconciles them against NetBox via its REST API. It tracks configuration drift at the field level, transitions disappeared VMs to a `decommissioning` state instead of deleting them outright, and dispatches structured HTML and plain-text alerts through `nodemailer` to a local SMTP/Mailpit instance.

### Key Capabilities
- **Canonical VM Normalization:** Standardizes hostname, platform, external ID, power state, vCPUs, memory, disk, OS, owner, IP addresses, and cluster/region metadata into a single `NormalizedVM` contract.
- **Idempotent Reconciliation:** Creates missing VMs, updates changed attributes, and leaves unchanged VMs untouched across repeated sync runs (`0` writes on steady state).
- **Drift & Orphan Management:** Computes field-level diffs (`powerState`, `vcpus`, `memoryMb`, `diskGb`, `os`, `owner`, `ips`, `clusterRegion`) and marks unreferenced managed VMs as `decommissioning` within the active platform scope.
- **Structured Email Alerting:** Sends summary metrics and drift/orphan HTML tables via SMTP (`nodemailer`) to Mailpit, supporting severity levels (`[INFO]`, `[DRIFT]`, `[CRITICAL]`) and environment toggles (`ALERTS_ENABLED`, `ALERT_ON_NO_CHANGE`).
- **NetBox Inventory CLI Utilities:** Built-in scripts (`vm:list`, `vm:delete`, `vm:delete-all`) to inspect and clean up managed VMs safely via the NetBox REST API.

---

## Architecture Diagram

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

---

## Tech Stack & Architectural Rationale

| Component | Version / Release | Why We Used It |
| :--- | :--- | :--- |
| **Node.js** | v20+ (LTS) | Fast, event-driven runtime well-suited for asynchronous REST calls and CLI/worker orchestration. |
| **TypeScript** | Strict typing (`tsx` runner) | Enforces compile-time contracts across `NormalizedVM`, field-level diffs, and NetBox API payloads. |
| **NetBox** | 4.7.7 | Acts as the Single Source of Truth (SSoT) CMDB with a structured virtualization data model, Web UI, and REST API. |
| **PostgreSQL** | Containerized (Docker) | Persistent relational backing store for NetBox's inventory and configuration state. |
| **Redis** | Containerized (Docker) | Supports NetBox caching, background task brokering, and local queue/state dependencies. |
| **Mailpit** | Containerized local SMTP | Captures outgoing `[INFO]`, `[DRIFT]`, and `[CRITICAL]` HTML/text emails locally without risking external delivery. |
| **Adminer** | Containerized Web UI | Provides lightweight browser-based PostgreSQL inspection during local development and debugging. |
| **Docker Compose** | v2+ / v5+ | Spins up the entire local backing stack reproducibly with a single command. |
| **`node:test` + `tsx`** | Built-in Node test runner | Executes fast, zero-bloat deterministic unit and alert tests (`9/9` passing). |

### Prototype Scope: Why Docker Compose & Mock Data?
Because this submission is a **prototype** built to demonstrate reconciliation, drift detection, non-destructive orphan handling, and alert workflows reliably, using **Docker Compose** with **mock VM data** is an intentional design choice:
- **Reproducible, self-contained setup:** Any reviewer can launch NetBox 4.7.7 and Mailpit locally without provisioning cloud accounts, configuring IAM credentials, or incurring cloud costs.
- **Deterministic demos & testing:** Simulated collectors allow on-demand reproduction of initial sync, steady-state idempotency, field-level drift, orphan `decommissioning`, and `[CRITICAL]` failure alerts.
- **Seamless path to production SDKs:** Because discovery sits behind pluggable collectors (`src/collectors/`) feeding a canonical `NormalizedVM` schema, replacing mock collectors with live AWS, Azure, GCP, Proxmox, or VMware SDKs requires zero changes to `SyncEngine` or NetBox reconciliation logic.

---

## Local Infrastructure & Ports

| Service | Local Address / URL | Role |
| :--- | :--- | :--- |
| **NetBox** | `http://localhost:8000` | CMDB / Single Source of Truth and REST API |
| **Mailpit Web UI** | `http://localhost:8025` | Web inbox for inspecting HTML & text alert emails |
| **Mailpit SMTP** | `localhost:1025` | Local SMTP server for `nodemailer` |
| **Adminer** | `http://localhost:8081` | Web UI for inspecting PostgreSQL database tables |
| **PostgreSQL** | Internal Docker network | Primary database for NetBox |
| **Redis** | Internal Docker network | Caching and background task broker for NetBox |

---

## Project Structure

```text
vm-inventory-sync/
├── src/
│   ├── alerts/
│   │   ├── alert.service.ts      # Centralized alert recording & notification dispatch
│   │   └── email.alerter.ts      # Nodemailer HTML table & plain-text email sender
│   ├── cli/
│   │   ├── sync-once.ts          # CLI entry point for one-off sync runs
│   │   ├── simulate-drift.ts     # Drift & orphan simulation runner
│   │   ├── list-vms.ts           # List managed VMs from NetBox
│   │   ├── delete-vm.ts          # Delete a single NetBox VM by ID
│   │   └── delete-all-vms.ts     # Bulk delete managed NetBox VMs (--confirm)
│   ├── collectors/               # Pluggable platform collectors (AWS, Azure, GCP, Proxmox, VMware)
│   ├── config/                   # Typed environment configuration loader
│   ├── normalizer/               # Canonical NormalizedVM mapping
│   ├── queue/                    # Queue / worker orchestration
│   ├── sync/
│   │   ├── netbox.client.ts      # NetBox REST API client (CRUD + bulk operations)
│   │   └── sync.engine.ts        # Idempotent reconciliation, diffing & orphan logic
│   ├── types/
│   │   └── vm.types.ts           # NormalizedVM, DriftEvent, FieldDiff & SyncSummary types
│   └── index.ts                  # Scheduled worker / service entry point
├── tests/
│   ├── 01-sync-engine.test.ts    # Unit tests for SyncEngine reconciliation, diffs & orphans
│   └── 02-email-alerter.test.ts  # Unit tests for alert severity, formatting & toggles
├── .env.example                  # Documented environment variable template
├── docker-compose.yml            # Local infrastructure stack definition
├── package.json                  # Scripts and dependencies
├── SETUP.md                      # Detailed deployment & setup guide
├── DEMO.md                       # Step-by-step live demo walkthrough
└── README.md
```

---

## Quick Start & Documentation

For full step-by-step installation, token generation, and demonstration scripts, refer to:
- **[`docs/SETUP.md`](./docs/SETUP.md)** — Complete deployment, Docker Compose, `.env` configuration, and CLI reference.
- **[`docs/DEMO.md`](./docs/DEMO.md)** — Guided live demo script covering idempotency, drift detection, Mailpit alerts, and cleanup.

### Quick Commands
```bash
# 1. Start local infrastructure (NetBox, PostgreSQL, Redis, Adminer, Mailpit)
docker compose up -d

# 2. Install dependencies & configure environment
npm install
cp .env.example .env   # Add your NETBOX_TOKEN

# 3. Run automated unit & alert tests (9/9 passing)
npm test

# 4. Run sync, drift demo, and inventory admin utilities
npm run sync:once
npm run demo:drift
npm run vm:list
npm run vm:delete -- <vmId>
npm run vm:delete-all -- --confirm
```

---

## Notes & Future Enhancements
- **Live Connectors:** Swap simulated platform collectors in `src/collectors/` with live cloud/hypervisor SDKs or APIs as needed.
- **NetBox IPAM:** Extend NetBox writes from metadata comments to dedicated `virtualization/interfaces` and `ipam/ip-addresses` objects for full IPAM modeling.
- **Webhook Integrations:** Connect `WEBHOOK_ALERT_URL` to Slack, Microsoft Teams, or PagerDuty alongside SMTP notifications.