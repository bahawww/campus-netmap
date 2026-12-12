import type { ServerPlugin } from './host.ts'
import { alarms } from './alarms.ts'
import { auditLog } from './audit.ts'
import { auth } from './auth.ts'
import { backup } from './backup.ts'
import { collab } from './collab.ts'
import { diagnostics } from './console.ts'
import { logs } from './logs.ts'
import { maintenance } from './maintenance.ts'
import { mcp } from './mcp.ts'
import { monitor } from './monitor.ts'
import { notifications } from './notifications.ts'
import { plans } from './plans.ts'
import { reports } from './reports.ts'
import { sla } from './sla.ts'
import { timeTravel } from './timetravel.ts'
import { apiTokens } from './tokens.ts'
import { versions } from './versions.ts'
import { metrics } from './metrics/index.ts'
import { vendors } from './vendors/index.ts'

// Plugin server, urutan penting: auth lebih dulu (gerbang + pengguna di req), collab sebelum yang lain (memuat dokumen dari SQLite).
// mcp sebelum auth: /mcp memakai token Bearer sendiri (bukan cookie sesi), lihat server/mcp.ts. apiTokens sesudah auth (butuh sesi + cek Origin).
// timeTravel sebelum monitor: /api/status/at harus ditangani sebelum prefiks /api/status milik monitor.
// Dipakai oleh vite.config.ts (dev) dan server/index.ts (produksi, tanpa Vite).
export const serverPlugins = (env: { NETMAP_USER?: string; NETMAP_PASS?: string }): ServerPlugin[] => [mcp(), auth(env), apiTokens(), collab(), timeTravel(), monitor(), alarms(), notifications(), logs(), diagnostics(), reports(), maintenance(), sla(), metrics(), vendors(), versions(), plans(), backup(), auditLog()]
