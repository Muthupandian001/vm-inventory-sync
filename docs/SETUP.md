# Deployment & Setup Guide (`vm-inventory-sync`)

This guide covers local setup, Docker Compose infrastructure deployment, environment configuration, test execution, and NetBox inventory management commands.

---

## 1. Prerequisites

Ensure the following tools are installed on your machine:

* **Node.js:** v20+ (with `npm`)
* **Docker & Docker Compose:** v2+ (for NetBox 4.7.7, PostgreSQL, Redis, Adminer, and Mailpit)
* **Git:** To clone and manage the repository

---

## 2. Clone & Install Dependencies

```bash
git clone [https://github.com/Muthupandian001/vm-inventory-sync.git](https://github.com/Muthupandian001/vm-inventory-sync.git)
cd vm-inventory-sync
npm install
```

---

## 3. Start Local Infrastructure (Docker Compose)

Start NetBox 4.7.7, PostgreSQL, Redis, Adminer, and Mailpit in detached mode:

```bash
docker compose up -d
```
> **Note:** On first boot (or after recreating containers), NetBox runs initial Django/PostgreSQL migrations and takes **30–90 seconds** before `http://localhost:8000` starts accepting connections. Wait until `docker compose ps` shows `netbox` as healthy (or `curl -I http://localhost:8000` responds) before generating an API token or running `npm run sync:once`.

Verify all containers are running and healthy:

```bash
docker compose ps
```

### Local Service Endpoints

| Service | URL / Port | Purpose |
| :--- | :--- | :--- |
| **NetBox Web UI & REST API** | `http://localhost:8000` | Source-of-truth VM inventory & REST API (`/api/`) |
| **Mailpit Web UI** | `http://localhost:8025` | Inspect outgoing `[INFO]`, `[DRIFT]`, and `[CRITICAL]` alert emails |
| **Mailpit SMTP Server** | `localhost:1025` | Local SMTP sink used by `EmailAlerter` |
| **Adminer Web UI** | `http://localhost:8081` | Optional browser-based PostgreSQL inspection tool |
| **PostgreSQL** | Internal Docker network | Persistent backing database for NetBox |
| **Redis** | Internal Docker network | Caching & background task queue for NetBox |

> **Note:** On a fresh `docker compose up -d`, NetBox may take 30–60 seconds to finish database migrations before `http://localhost:8000` becomes ready.

---

## 4. Generate a NetBox API Token

1. Open NetBox at `http://localhost:8000` and log in using the superuser credentials configured in `docker-compose.yml` (`SUPERUSER_NAME` / `SUPERUSER_PASSWORD`, default: `admin` / `admin`).
2. Navigate to **Admin $\rightarrow$ Authentication $\rightarrow$ API Tokens** (or your user profile $\rightarrow$ **API Tokens**).
3. Click **Add Token**, enable **Write enabled**, and copy the generated token value.

---

## 5. Configure Environment Variables

Copy the example environment file and populate your NetBox token:

```bash
cp .env.example .env
```

Review and update `.env` (refer to `.env.example` for inline descriptions of each variable):

```env
PORT=3000
NETBOX_URL=http://localhost:8000
NETBOX_TOKEN="<your-netbox-api-token>"

REDIS_HOST=localhost
REDIS_PORT=6379
CRON_SCHEDULE=*/5 * * * *

SMTP_HOST=localhost
SMTP_PORT=1025
ALERT_FROM="VM Inventory Sync <vm-sync@localhost>"
ALERT_TO="infra-alerts@localhost"
WEBHOOK_ALERT_URL=

ALERTS_ENABLED=true
ALERT_ON_NO_CHANGE=false
```

## 6. Verify Setup & Run Automated Tests

Run the unit and alert test suite (`node:test` + `tsx`) to verify reconciliation logic, field-level drift detection, orphan scoping, and email alert formatting without external dependencies:

```bash
npm test
```

Expected output: all 9 tests passing (`0` failures).

---

## 7. Operational & Admin CLI Commands

### Running the Service & Sync Cycles
```bash
# Start the service in watch mode (development)
npm run dev

# Run a single reconciliation cycle against NetBox
npm run sync:once

# Simulate configuration drift against synced VMs
npm run demo:drift

# Build TypeScript and run compiled output (production)
npm run build
npm start
```

### NetBox Inventory Inspection & Cleanup
```bash
# List all managed VMs currently stored in NetBox (with IDs and status)
npm run vm:list

# Delete a single VM by its NetBox numeric ID
npm run vm:delete -- <vmId>

# Delete all managed VMs from NetBox (requires --confirm safety flag)
npm run vm:delete-all -- --confirm
```

---

## 8. Stopping or Resetting the Environment

```bash
# Stop containers while preserving NetBox database state
docker compose down

# Stop containers and wipe all Docker volumes (full clean slate)
docker compose down -v
```