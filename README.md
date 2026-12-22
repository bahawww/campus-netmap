# Campus NetMap

**Open-source, self-hosted 2D/3D indoor network digital twin, collaborative floorplan CAD editor, and real-time campus NMS.**

[![CI](https://github.com/bahawww/campus-netmap/actions/workflows/ci.yml/badge.svg)](https://github.com/bahawww/campus-netmap/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![Node.js](https://img.shields.io/badge/Node.js-%3E%3D22.18-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=000)
![SQLite](https://img.shields.io/badge/SQLite-node%3Asqlite-003B57?logo=sqlite&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Alpine%20~35MB%20RAM-2496ED?logo=docker&logoColor=white)

[Key Capabilities](#key-capabilities) · [Architecture](#architecture) · [Quick Start](#quick-start) · [Configuration](#configuration) · [Security](#security-model) · [Testing & CI](#testing--quality-gates) · [Release Workflow](#release--maintenance-workflow) · [Contributing](#contributing)

---

## Why Campus NetMap?

Universities, hospitals, and multi-building IT teams typically split physical network documentation across static spreadsheets, disconnected CAD drawings, and proprietary vendor-locked NMS suites. **Campus NetMap** provides an open-source, self-hosted alternative that unifies interactive 2D/3D indoor floorplans, real-time CRDT collaboration, deterministic topology and single-point-of-failure (SPOF) analysis, live network monitoring, and reporting in a **single standalone Node.js + SQLite process** (~30–40 MB RAM in Docker, with zero external database dependencies).

![3D digital twin of a building with devices placed by floor](docs/screenshots/readme/twin-3d.png)

| Floorplan (light) | Floorplan (dark) |
| :---: | :---: |
| ![2D floorplan in light theme](docs/screenshots/readme/map-light.png) | ![2D floorplan in dark theme](docs/screenshots/readme/map-dark.png) |
| **Overview dashboard** | **Network topology** |
| ![Overview with availability, latency and items needing attention](docs/screenshots/readme/overview.png) | ![Topology tree from router to switches to access points](docs/screenshots/readme/topology.png) |

### On the phone

<p align="center">
  <img src="docs/screenshots/readme/mobile-overview.png" width="30%" alt="Overview on a phone">
  <img src="docs/screenshots/readme/mobile-topology.png" width="30%" alt="Topology list on a phone">
  <img src="docs/screenshots/readme/mobile-devices.png" width="30%" alt="Device list on a phone">
</p>

<sub>Screenshots use generated demo data. The interface is in Indonesian.</sub>

---

## Key Capabilities

- **2D WebGL & 3D Multi-Storey Digital Twin**
  Interactive vector floorplans ([MapLibre GL JS](https://maplibre.org/)) paired with a 3D architectural renderer ([Three.js](https://threejs.org/)) featuring extruded rooms and corridors, multi-floor stairs, vertical cable risers, rack elevations, log-distance Wi-Fi RSSI coverage estimation, visual version diffs, and historical status replay (time travel).
- **Real-Time Collaborative CAD Editor (Desktop & Mobile)**
  Multi-user floorplan editing powered by [Yjs](https://yjs.dev/) CRDTs over WebSocket with live presence cursors, per-user undo/redo, vertex/edge/grid snapping, 45° ortho mode, wall-magnet snapping, cross-floor copy/paste, and a touch-friendly mobile bottom-navbar editor.
- **Clean, Mobile-Ready Interface**
  Light and dark themes, bottom navigation on phones, smooth page and panel transitions, and an installable web app with a basemap served by the app itself and a read-oriented offline mode for places without signal.
- **Deterministic Graph & Topology Engine**
  Pure-function network graph analysis ([Graphology](https://graphology.github.io/)) with bidirectional Dijkstra shortest-path routing, blast-radius and SPOF impact calculation, automatic topology pattern classification (`Ring`, `Mesh`, `Star`, `Bus`, `Tree`, `Hybrid`) with live health scoring, and a custom orthogonal layout engine.
- **Live Monitoring, SLA & Alert Escalation**
  Supports three monitoring modes out of the box:
  - **LibreNMS API v0** (`server/librenms.ts`) for live device status, active alerts, and port telemetry
  - **Remote LAN Probe** (`scripts/probe.mjs`) for isolated campus VLANs reporting to `/api/probe/report`
  - **Built-in ICMP Ping** fallback when the server has direct device reachability
  Includes hourly RTT/uptime rollups, SLA tracking, maintenance windows, alarm acknowledgement/escalation, and Telegram notifications.
- **Declarative WebMCP & Streamable HTTP MCP**
  Ships with role-gated declarative WebMCP tool schemas (`src/webmcp.ts`, [docs/webmcp-report.md](docs/webmcp-report.md)) for browser agents alongside a Streamable HTTP MCP server (`/mcp`, [docs/mcp.md](docs/mcp.md)) and multi-vendor SNMP/Cisco/MikroTik adapter hub ([docs/multivendor.md](docs/multivendor.md)).
- **Versioning, Audit Trail & Exports**
  Automatic and manual gzipped map snapshots with atomic admin restore, full audit logs, vector floorplan PDF exports, and Excel device/cable inventories.

---

## Architecture

Campus NetMap runs in production as a **single standalone Node.js 22 process** (`node server/index.ts`) using native `node:http`, `node:sqlite`, and built-in TypeScript type stripping, serving the Next.js 16 (App Router, Turbopack) client from `.next/` alongside the backend plugin stack (`server/plugins.ts`). All state (CRDT update log, users, sessions, telemetry history, alarms, versions, and audit records) lives in one SQLite database (`netmap.db` in WAL mode) with automated daily `VACUUM INTO` backups.

```mermaid
flowchart LR
  subgraph Client["Browser (React 19 + Next.js 16 + TypeScript)"]
    UI["MapLibre 2D · Three.js 3D · Topology · NMS"]
    Store["Zustand Stores"]
    YLocal["Local Y.Doc"]
    UI <--> Store <--> YLocal
  end

  subgraph Server["Standalone Node 22 Server"]
    Auth["Auth & RBAC<br/>(scrypt, SHA-256 sessions)"]
    Collab["CRDT Collab (/collab)<br/>+ Fail-Closed Validator"]
    Monitor["Monitor, Alarms, SLA<br/>LibreNMS · Probe · Ping · Time-Travel"]
    Versions["Versions, Plans, Backup & Audit"]
    YServer[("Server Y.Doc")]
    Collab <--> YServer
    Monitor --> YServer
    Versions <--> YServer
  end

  DB[("SQLite (WAL)<br/>/data/netmap.db")]
  External["LibreNMS / LAN Probe / Telegram"]

  YLocal <-- WebSocket --> Collab
  UI -- HTTP --> Auth
  YServer & Auth & Monitor & Versions --> DB
  Monitor <--> External
```

### Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend UI | React 19, Next.js 16 (App Router, Turbopack), TypeScript 6, Zustand, Tailwind CSS 4, Base UI primitives (`src/ui/`), Tabler icons |
| 2D / 3D & Diagrams | MapLibre GL JS (`react-map-gl`), Three.js, `@xyflow/react`, Recharts |
| Collaboration | Yjs (CRDT) + `y-websocket` with fail-closed server-side validation |
| Backend & Storage | Node.js 22 (`node:http`, `node:sqlite`), custom server plugin host (`server/plugins.ts`) |
| Graph & Analysis | `graphology`, `graphology-shortest-path`, custom pure geometry (`src/geo.ts`) & layout (`src/topology/tidy.ts`) |
| Exports | `jspdf`, `jspdf-autotable`, `write-excel-file` (lazy-loaded) |
| Testing & Linting | Jest (`next/jest`), Playwright E2E, Testing Library, `fast-check`, `oxlint` |

For detailed data models, CRDT conflict rules, and plugin boundaries, see [docs/architecture.md](docs/architecture.md).

---

## Quick Start

### Prerequisites

- **Node.js `>= 22.18`** (required for `node:sqlite` and native TypeScript type stripping) — or **Docker**

### Local Development

1. Clone and install dependencies:

   ```bash
   git clone https://github.com/bahawww/campus-netmap.git
   cd campus-netmap
   npm ci
   ```

2. Create `.env.local` for bootstrapping the initial admin account (used only when the `users` table is empty):

   ```bash
   cat <<'EOF' > .env.local
   NETMAP_USER=admin
   NETMAP_PASS=change-this-strong-password
   EOF
   ```

3. Start the dev server (`node server/index.ts` in Next dev mode with HMR, storing dev data in `.netmap-data/`):

   ```bash
   npm run dev
   ```

4. Open `http://localhost:3073` and sign in. On first startup with an empty database, the server seeds sample campus buildings, rooms, devices, and links from `public/data/`.

### Production Deployment (Docker)

The multi-stage [Dockerfile](Dockerfile) builds an offline-ready Alpine image running as non-root `USER node` with a built-in `GET /healthz` healthcheck:

```bash
docker build -t campus-netmap .
docker run -d \
  --name campus-netmap \
  --restart unless-stopped \
  --memory 512m \
  -p 3073:3073 \
  --env-file .env.local \
  -v /path/to/netmap-data:/data \
  campus-netmap
```

### Seed Data & Custom Floorplans

`public/data/` is read only when initializing an empty database:

- `public/data/building.json` — building metadata, map center, and floor definitions (`{ level, name }`)
- `public/data/rooms.geojson` — room, corridor, stair, and void polygons
- `public/data/devices.geojson` — device points (`router`, `switch`, `ap`, `server`)

Regenerate placeholder sample data with `node scripts/gen-sample-data.mjs`. For real campuses, draw floorplans directly in the in-app CAD editor, trace over uploaded floorplan images, or import GeoJSON/JSON snapshots via `server/cli.ts`.

---

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `PORT`, `HOST` | `3073`, `0.0.0.0` | HTTP server bind address |
| `NETMAP_DATA` | `./.netmap-data` (`/data` in Docker) | Persistent directory for `netmap.db`, floorplan images (`plans/`), and daily backups (`backup/`) |
| `NETMAP_USER`, `NETMAP_PASS` | — | Initial admin credentials (used only on first boot when `users` is empty) |
| `NETMAP_TRUST_PROXY` | — | Enable trusting `X-Forwarded-For` / `X-Forwarded-Proto` behind a reverse proxy |
| `NETMAP_LIBRENMS_URL`, `NETMAP_LIBRENMS_TOKEN` | — | LibreNMS API v0 endpoint and read-only token (overrides probe/ping modes) |
| `NETMAP_LIBRENMS_PUBLIC_URL`, `NETMAP_LIBRENMS_INTERVAL` | URL, `60` | Browser link base URL and polling interval in seconds for LibreNMS |
| `NETMAP_PROBE_TOKEN` | — | Shared token (`>= 16` chars) enabling remote LAN probe mode (`scripts/probe.mjs`) |
| `NETMAP_SLA_TARGET` | — | Target uptime percentage for SLA tracking |
| `NETMAP_TELEGRAM_TOKEN`, `NETMAP_TELEGRAM_CHAT` | — | Telegram bot token and chat ID for batched UP/DOWN notifications |
| `NETMAP_ESCALATE_MIN`, `NETMAP_TELEGRAM_ESCALATE_CHAT` | `15`, default chat | Unacknowledged alarm escalation interval in minutes (`0` disables) and optional escalation chat |

---

## Admin CLI

`server/cli.ts` provides operational commands for backups, map imports, and user management (run directly or inside Docker via `docker exec -i campus-netmap node server/cli.ts ...`):

```bash
# Export current map state to JSON
node server/cli.ts export > map-backup.json

# Import a JSON snapshot or seed directory (stop server first; saves a safety snapshot automatically)
node server/cli.ts import map-backup.json

# Manage users (passwords read from stdin)
printf '%s\n' 'strong-password' | node server/cli.ts user add alice editor "Alice"
printf '%s\n' 'new-password'    | node server/cli.ts user passwd alice
node server/cli.ts user list

# Trigger an immediate SQLite VACUUM INTO backup
node server/cli.ts backup
```

---

## Security Model

Security boundaries are enforced server-side across all HTTP and WebSocket surfaces:

- **Server-Enforced RBAC**: `viewer`, `editor`, and `admin` roles are checked on every API endpoint and WebSocket `/collab` upgrade.
- **Credential & Session Hygiene**: Passwords use `scrypt`; session tokens are stored only as SHA-256 hashes with 7-day expiry and per-username/per-IP login rate limiting.
- **Fail-Closed CRDT Validation**: Every incoming Yjs mutation is validated per entity (`server/validate.ts`) before persistence; invalid or unauthorized writes are rolled back and logged. Viewer WebSocket connections filter out `y-protocols/sync` write frames before they reach `Y.Doc`.
- **CSRF & Transport Controls**: Non-GET requests and WebSocket upgrades validate `Origin` against `Host`. Probe authentication uses constant-time token comparison.
- **Safe Execution & Isolation**: ICMP ping arguments are validated and executed without a shell. LibreNMS responses strip sensitive SNMP credentials before reaching the browser. Production containers run as non-root `USER node`.

See [SECURITY.md](SECURITY.md) for supported branches and private vulnerability reporting instructions.

---

## Testing & Quality Gates

Every pull request and push to `main` or `beta` is gated by [.github/workflows/ci.yml](.github/workflows/ci.yml) on Node.js 22:

| Command | Scope |
| --- | --- |
| `npm run typecheck` | Strict TypeScript checks across frontend (`tsconfig.app.json`) and server (`tsconfig.node.json`) |
| `npm run lint` | Fast static linting with `oxlint` |
| `npm test` | Jest unit, validator, hygiene, and server integration test suites |
| `npm run test:e2e` | Multi-viewport Playwright E2E suite |
| `npm run build` | Production `next build` verification |

---

## Release & Maintenance Workflow

Campus NetMap follows a structured three-branch promotion pipeline with pull request reviews and CI checks at every stage:

- **`alpha`** — active feature integration.
- **`beta`** — staging and soak-testing branch promoted from `alpha` via PR.
- **`main`** — stable production branch promoted from `beta` via PR, keeping existing campus map databases intact.

See [CHANGELOG.md](CHANGELOG.md) for milestone history and upcoming changes.

---

## Documentation

> Some design notes in `docs/` are written in Indonesian.

| Document | Topic |
| --- | --- |
| [docs/architecture.md](docs/architecture.md) | System architecture, Yjs CRDT data flow, server plugins, and data model |
| [docs/invariants.md](docs/invariants.md) | Domain, geometric, and UI invariants enforced across the codebase |
| [docs/research-digital-twin.md](docs/research-digital-twin.md) | Digital twin design research and 3D modeling decisions |
| [docs/webmcp-report.md](docs/webmcp-report.md) | Declarative WebMCP tool schemas and browser verification report |

---

## Contributing

Contributions—including bug fixes, vendor telemetry adapters, UI localization, tests, and security reviews—are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) before opening an issue or pull request.

## License

Released under the [MIT License](LICENSE).
