import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Satu file SQLite untuk semua data server: dokumen peta (update Yjs), versi, pengguna, sesi, status perangkat.
// Lokasi: NETMAP_DATA (di Docker: /data), bawaan ./.netmap-data. node:sqlite bawaan Node 22, sinkron, tanpa dependency.
export const dataDir = resolve(process.env.NETMAP_DATA || resolve(process.cwd(), '.netmap-data'))
mkdirSync(dataDir, { recursive: true })

const MIGRATIONS = [
  `CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
   CREATE TABLE ydoc_updates (id INTEGER PRIMARY KEY AUTOINCREMENT, data BLOB NOT NULL);
   CREATE TABLE versions (id TEXT PRIMARY KEY, t INTEGER NOT NULL, label TEXT NOT NULL, auto INTEGER NOT NULL, counts TEXT NOT NULL, data BLOB NOT NULL);
   CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
     role TEXT NOT NULL CHECK (role IN ('viewer','editor','admin')), hash TEXT NOT NULL, disabled INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
   CREATE TABLE sessions (sid TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created INTEGER NOT NULL, expires INTEGER NOT NULL);
   CREATE TABLE device_status (id TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE status_events (seq INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL);
   CREATE TABLE rtt_hourly (id TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL, up INTEGER NOT NULL, rtt_n INTEGER NOT NULL, rtt_sum REAL NOT NULL,
     rtt_min REAL, rtt_max REAL, PRIMARY KEY (id, hour));`,
  `CREATE TABLE alarms (id INTEGER PRIMARY KEY, device TEXT NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL, opened INTEGER NOT NULL,
     state TEXT NOT NULL CHECK (state IN ('open','ack','resolved')), ack_by TEXT, ack_at INTEGER, resolved_at INTEGER, note TEXT);
   CREATE INDEX alarms_state ON alarms (state);
   CREATE INDEX alarms_device_state ON alarms (device, state);`,
  `CREATE TABLE maintenance (id INTEGER PRIMARY KEY, title TEXT NOT NULL, start INTEGER NOT NULL, "end" INTEGER NOT NULL,
     scope TEXT NOT NULL CHECK (scope IN ('device','building','all')), target TEXT, created_by TEXT, created INTEGER NOT NULL);
   CREATE INDEX maintenance_end ON maintenance ("end");
   ALTER TABLE alarms ADD COLUMN suppressed INTEGER NOT NULL DEFAULT 0;`,
  // parent: id alarm akar (korelasi root cause, server/alarms.ts correlate); NULL = akar atau alarm sendiri
  `ALTER TABLE alarms ADD COLUMN parent INTEGER;`,
  // Eskalasi alarm open yang belum di-ack (server/alarms.ts escalate): jumlah kirim ulang dan waktu terakhir
  `ALTER TABLE alarms ADD COLUMN escalations INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE alarms ADD COLUMN last_escalated INTEGER;`,
  // Log audit (server/audit.ts): user = username pelaku, NULL bila tidak dikenal; dipangkas 180 hari di housekeeping monitor
  `CREATE TABLE audit (seq INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, user TEXT, action TEXT NOT NULL, target TEXT, detail TEXT);
   CREATE INDEX audit_t ON audit (t);`,
  // Idempotency-Key (server/idem.ts): respons 2xx POST, dibuang setelah 10 menit
  `CREATE TABLE idem (k TEXT PRIMARY KEY, t INTEGER NOT NULL, status INTEGER NOT NULL, body TEXT NOT NULL);`,
  // Notifikasi (server/notifications.ts): user NULL = semua orang; dibaca/tunda per pengguna. Alarm yang sudah aktif ikut diisi.
  `CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('alarm','mention','system')),
     title TEXT NOT NULL, body TEXT, device TEXT, alarm_id INTEGER, user TEXT);
   CREATE INDEX notifications_t ON notifications (t);
   CREATE TABLE notification_reads (user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     notification_id INTEGER NOT NULL REFERENCES notifications(id) ON DELETE CASCADE, read_at INTEGER, snooze_until INTEGER, PRIMARY KEY (user_id, notification_id));
   INSERT INTO notifications (t, kind, title, device, alarm_id) SELECT opened, 'alarm', name || ' mati', device, id FROM alarms WHERE state IN ('open','ack');`,
  // Syslog perangkat (server/logs.ts), 30 hari / 100 ribu baris
  `CREATE TABLE logs (id INTEGER PRIMARY KEY AUTOINCREMENT, t INTEGER NOT NULL, device TEXT, host TEXT NOT NULL, ip TEXT NOT NULL,
     level TEXT NOT NULL CHECK (level IN ('error','warning','info')), program TEXT NOT NULL, message TEXT NOT NULL);
   CREATE INDEX logs_t ON logs (t);`,
  // Fitur syslog dihapus: buang tabel logs bila ada
  `DROP TABLE IF EXISTS logs;`,
  // Agregat trafik antarmuka per jam dan pembatasan gedung per pengguna
  `CREATE TABLE IF NOT EXISTS iface_hourly (device TEXT NOT NULL, iface TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL, in_bps_sum REAL NOT NULL, out_bps_sum REAL NOT NULL, err_sum INTEGER NOT NULL, cpu_sum REAL, mem_sum REAL, PRIMARY KEY (device, iface, hour));
   ALTER TABLE users ADD COLUMN allowed_buildings TEXT;`,
  // Hitung anak alarm aktif (notifications.affected, alertOut): subquery parent+state tanpa indeks men-scan seluruh tabel alarms
  `CREATE INDEX alarms_parent_state ON alarms (parent, state);`,
]

// Satu koneksi per proses, juga saat modul server dimuat ulang (globalThis tetap)
const g = globalThis as { netmapDb?: DatabaseSync }
export const db: DatabaseSync = g.netmapDb ??= open()

function open() {
  const d = new DatabaseSync(resolve(dataDir, 'netmap.db'))
  d.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
  const v = Number((d.prepare('PRAGMA user_version').get() as { user_version: number }).user_version)
  for (let i = v; i < MIGRATIONS.length; i++) {
    d.exec('BEGIN')
    try { d.exec(MIGRATIONS[i]); d.exec(`PRAGMA user_version = ${i + 1}`); d.exec('COMMIT') } catch (e) { d.exec('ROLLBACK'); throw e }
  }
  d.exec('CREATE INDEX IF NOT EXISTS rtt_hourly_hour ON rtt_hourly (hour)')
  return d
}

export function tx<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
}

export const meta = {
  get: (k: string) => (db.prepare('SELECT v FROM meta WHERE k = ?').get(k) as { v: string } | undefined)?.v,
  set: (k: string, v: string) => void db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, v),
}
