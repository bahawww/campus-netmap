# Campus NetMap — WebMCP Declarative Tools & Verification Report

**Branch:** `feat/ui-redesign-webmcp`  
**Verification Target:** `http://127.0.0.1:5175` (Chrome 158.0.8127.36 `--enable-features=WebMCP`)  
**Date:** 2026-11-25

---

## 1. Declarative WebMCP Tools Implemented

All read-only search/filter/navigation forms use `toolautosubmit`. All write/mutation forms **omit** `toolautosubmit` and are gated by user role (`editor` / `admin` on client UI + server-side session enforcement).

| Tool Name | Location | `toolautosubmit` | Auth Role | Parameters |
|---|---|---|---|---|
| `search_device` | `src/components/DevicePanel.tsx` | `true` | Any logged-in | `query` (search) |
| `filter_devices_by_status` | `src/components/DevicePanel.tsx` | `true` | Any logged-in | `status` (`all` \| `down`) |
| `filter_by_building` | `src/components/DevicePanel.tsx` | `true` | Any logged-in | `buildingId` (`""` or building ID) |
| `switch_floor` | `src/components/FloorSwitcher.tsx` | `true` | Any logged-in | `level` (0-based floor index) |
| `get_device_detail` | `src/components/DevicePanel.tsx` | `true` | Any logged-in | `deviceId` (device ID) |
| `add_device` | `src/components/EditorPanel.tsx` | `false` | `editor` / `admin` | `name` (required), `type`, `ip`, `mac` |
| `edit_device` | `src/components/inspectors.tsx` | `false` | `editor` / `admin` | `name`, `type`, `ip`, `mac`, `model`, `notes`, `room` |
| `add_floor` | `src/components/EditorPanel.tsx` | `false` | `editor` / `admin` | `name`, `position` (`top` \| `below`) |
| `login` | `server/auth.ts` | `false` | Public | `user` (required), `pass` (required) |
| `change_password` | `server/auth.ts` | `false` | Any logged-in | `old` (required), `pass` (required) |
| `admin_add_user` | `server/auth.ts` | `false` | `admin` | `username`, `name`, `role`, `pass` |
| `admin_set_user_role` | `server/auth.ts` | `false` | `admin` | `role` (`viewer` \| `editor` \| `admin`) |
| `admin_reset_user_password` | `server/auth.ts` | `false` | `admin` | `pass` |
| `admin_toggle_user_status` | `server/auth.ts` | `false` | `admin` | `op` (`enable` \| `disable`) |
| `admin_delete_user` | `server/auth.ts` | `false` | `admin` | `op` (`delete`) |

---

## 2. Generated Tool Schemas (Extracted from DOM)

```json
[
  {
    "toolname": "search_device",
    "tooldescription": "Search campus network devices by name, IP address, MAC address, or room.",
    "toolautosubmit": true,
    "params": [
      { "name": "query", "type": "search", "required": false, "toolparamdescription": "Search query matching device name, IP, MAC address, or room name." }
    ]
  },
  {
    "toolname": "filter_devices_by_status",
    "tooldescription": "Filter the campus device list and map by operational status (all or down).",
    "toolautosubmit": true,
    "params": [
      { "name": "status", "type": "select", "options": ["all", "down"], "toolparamdescription": "Status filter: \"down\" to show only DOWN devices, or \"all\" to show all devices." }
    ]
  },
  {
    "toolname": "filter_by_building",
    "tooldescription": "Filter the campus map and device list to a specific building, or empty for all buildings.",
    "toolautosubmit": true,
    "params": [
      { "name": "buildingId", "type": "select", "toolparamdescription": "Building ID to focus on, or empty string for all buildings." }
    ]
  },
  {
    "toolname": "switch_floor",
    "tooldescription": "Switch the active building floor level on the indoor campus map.",
    "toolautosubmit": true,
    "params": [
      { "name": "level", "type": "select", "options": ["0", "1"], "toolparamdescription": "Zero-based floor level index (0 = floor 1, 1 = floor 2, etc.)." }
    ]
  },
  {
    "toolname": "get_device_detail",
    "tooldescription": "Open the detail panel for a specific network device and focus it on the map.",
    "toolautosubmit": true,
    "params": [
      { "name": "deviceId", "type": "select", "toolparamdescription": "Device ID to inspect." }
    ]
  },
  {
    "toolname": "add_device",
    "tooldescription": "Add a new network device (router, switch, ap, or server) to the active building and floor.",
    "toolautosubmit": false,
    "params": [
      { "name": "name", "type": "input", "required": true, "toolparamdescription": "Device hostname or label." },
      { "name": "type", "type": "select", "options": ["router", "switch", "ap", "server"], "toolparamdescription": "Device type: router, switch, ap, or server." },
      { "name": "ip", "type": "input", "required": false, "toolparamdescription": "Optional IPv4 address." },
      { "name": "mac", "type": "input", "required": false, "toolparamdescription": "Optional MAC address." }
    ]
  },
  {
    "toolname": "edit_device",
    "tooldescription": "Update properties of the currently selected network device (name, type, IP, MAC, model, notes, room).",
    "toolautosubmit": false,
    "params": [
      { "name": "name", "type": "input", "toolparamdescription": "Device hostname or label." },
      { "name": "type", "type": "select", "toolparamdescription": "Device type: router, switch, ap, or server." },
      { "name": "ip", "type": "input", "toolparamdescription": "IPv4 address (e.g. 192.168.1.10)." },
      { "name": "mac", "type": "input", "toolparamdescription": "MAC address (AA:BB:CC:DD:EE:FF)." },
      { "name": "model", "type": "input" },
      { "name": "notes", "type": "input" },
      { "name": "room", "type": "input" }
    ]
  },
  {
    "toolname": "add_floor",
    "tooldescription": "Add a new floor to the currently active building.",
    "toolautosubmit": false,
    "params": [
      { "name": "name", "type": "input", "toolparamdescription": "Name for the new floor (e.g. Lantai 3)." },
      { "name": "position", "type": "select", "options": ["top", "below"], "toolparamdescription": "Insert position: top or below current floor." }
    ]
  }
]
```

---

## 3. Verification Results

- `search_device` (`query="LTT"`): **PASS** (`Perangkat (` rendered)
- `filter_devices_by_status` (`status="down"`): **PASS** (`Hanya DOWN` filter active)
- `filter_by_building` (`buildingId` selected): **PASS** (building selected & `switch_floor` appeared)
- `switch_floor` (`level="1"`): **PASS**
- `get_device_detail` (`deviceId` selected): **PASS** (`DeviceDetail` opened)
- `add_device` (in Edit mode): **PASS** (device created & `edit_device` inspector opened)
- `edit_device` (`notes="verified-by-webmcp"`): **PASS** (`Perangkat diperbarui.` toast displayed)
- **Auth Gating (`viewer` role):** **PASS** — `viewerHasEditButton: false`; only `search_device`, `filter_devices_by_status`, `get_device_detail`, and `filter_by_building` are present in the DOM.

---

## 4. Proposed Imperative Tools (Report-Only — Not Implemented Yet)

For non-form canvas interactions (MapLibre GL & React Flow), the following imperative tools are proposed for a future phase using `navigator.modelContext.registerTool` / `document.modelContext.registerTool`:

1. **`pan_zoom_map({ center: [lng, lat], zoom, bearing?, pitch? })`** — Programmatically pan, zoom, or reset the MapLibre camera within campus bounds.
2. **`focus_device_on_map({ deviceId, zoom? })`** — Fly the MapLibre camera directly to a device's coordinates and switch to its building/floor.
3. **`set_topology_layout({ direction: "DOWN" | "RIGHT", grouped: boolean, showAp: boolean })`** — Control React Flow layout direction, building grouping, and AP visibility.
4. **`fit_topology_view({ nodeIds?: string[] })`** — Fit the React Flow viewport to all nodes or a filtered subset (e.g. all DOWN nodes).

---

## 5. Known Limitations

- In this environment's headless Chrome (`158.0.8127.36`), `navigator.modelContext` / `document.modelContext` is gated by Origin Trial / Canary runtime flags (`typeof navigator.modelContext === 'undefined'`), so declarative `<form[toolname]>` schemas and submissions were verified via DOM attribute inspection and programmatic form submission in headless Chrome.
- Feature detection (`isWebMCPSupported()` in `src/webmcp.ts`) ensures zero runtime errors in browsers without WebMCP support.
