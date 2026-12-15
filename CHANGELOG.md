# Changelog

All notable changes to **Campus NetMap** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and releases are promoted through the `alpha` → `beta` → `main` pipeline.

## [Unreleased]

Active development on `alpha` / `beta` preparing for the next `main` promotion:

- **MCP Server (`/mcp`)**: Stateless Streamable HTTP Model Context Protocol server (`@modelcontextprotocol/sdk`) with personal Bearer tokens, read-only token scopes, and two-phase `plan_changes` → `apply_changes` safe editing.
- **Multi-Vendor Telemetry Hub (`server/vendors/`)**: Unified normalized `DeviceSnapshot` adapters for Generic SNMP (v1/v2c/v3 via `net-snmp`), Cisco SNMP/CDP, MikroTik RouterOS REST API, LibreNMS, and deterministic mock mode.
- **Playwright E2E Suite & Docker CI**: Automated desktop (`1440×900`) and mobile (`375×812`) browser E2E tests and live `/healthz` container smoke tests in GitHub Actions.
- **UI & Mobile Polish**: Refined corner-radius tokens, mobile navbar ordering and overlap protection, compact critical alarm toasts, and empty-state illustrations.

## [0.1.0] - 2026-12-15

Baseline public open-source release on `main` (660+ commits, 76+ merged pull requests).

### Added

- **2D WebGL & 3D Architectural Digital Twin**: MapLibre GL JS vector indoor maps paired with a Three.js multi-storey 3D building renderer (extruded rooms/corridors, vertical cable risers, glass slabs, device models, visual diffs, and time-travel status replay).
- **Real-Time Collaborative CAD Editor**: Yjs CRDT synchronization over `/collab` WebSocket with presence cursors, per-user undo/redo, snapping/ortho/wall-magnet tools, desktop rail layout, and touch-friendly mobile bottom-navbar editor.
- **Deterministic Topology & Graph Analysis**: Pure-function `graphology` shortest path, blast-radius/SPOF impact scoring, orthogonal non-overlapping layout engine, automatic `Ring` / `Mesh` / `Star` / `Bus` / `Tree` / `Hybrid` pattern detection with live health badges, and property-based topology tests (`scripts/check-topology.mts`).
- **Monitoring, SLA & Alerting**: LibreNMS API v0 integration, remote LAN probe (`scripts/probe.mjs`), server ICMP ping fallback, hourly RTT/uptime rollups, SLA reporting, maintenance windows, alarm escalation, and Telegram alerts.
- **Standalone Node 22 + SQLite Runtime**: Zero-framework HTTP server (`node:http`, `node:sqlite`), server-side RBAC (`viewer` / `editor` / `admin`), fail-closed CRDT validator (`server/validate.ts`), gzipped map version snapshots with atomic restore, daily `VACUUM INTO` backups, audit logging, and admin CLI (`server/cli.ts`).
- **Reporting & Asset Labels**: Vector floorplan PDF exports, Excel inventories, and printable A4 QR labels (`/d/<id>`).
- **Declarative WebMCP Tools**: Role-gated browser agent tool declarations (`src/webmcp.ts`).
- **Open-Source Governance**: MIT License, comprehensive English documentation, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, and GitHub issue/PR templates.
