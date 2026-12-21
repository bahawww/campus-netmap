import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, unlinkSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Worker } from 'node:worker_threads'
import type { ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { dataDir, db } from './db.ts'

// Backup harian: VACUUM INTO menyalin database utuh (konsisten walau sedang dipakai) ke <data>/backup/netmap-YYYYMMDD.db; simpan 14 terakhir.
// Denah lantai (<data>/plans) ikut disalin ke plans-YYYYMMDD/ dengan rotasi yang sama. Tulis ke .tmp dulu, cek integritas, baru rename.
// Backup terjadwal berjalan di worker_threads (server/backupWorker.ts) agar event loop server tidak terblokir.
const KEEP = 14
const defaultDay = () => new Date().toISOString().slice(0, 10).replace(/-/g, '')
const prune = (dir: string, re: RegExp) =>
  readdirSync(dir)
    .filter((f) => re.test(f))
    .sort()
    .reverse()
    .slice(KEEP)
    .forEach((f) => rmSync(resolve(dir, f), { recursive: true, force: true }))

function backupPaths(day: string) {
  const backupDir = resolve(dataDir, 'backup')
  const file = resolve(backupDir, `netmap-${day}.db`)
  return {
    dbPath: resolve(dataDir, 'netmap.db'),
    backupDir,
    file,
    tmpFile: `${file}.tmp`,
    plansDir: resolve(dataDir, 'plans'),
    plansTo: resolve(backupDir, `plans-${day}`),
    keep: KEEP,
  }
}

export function backupNow(day = defaultDay()): string | null {
  const p = backupPaths(day)
  mkdirSync(p.backupDir, { recursive: true })
  if (existsSync(p.file)) return null
  // Gambar denah dulu: file .db yang menandai "hari ini sudah selesai" ditulis terakhir
  if (existsSync(p.plansDir) && !existsSync(p.plansTo)) {
    rmSync(`${p.plansTo}.tmp`, { recursive: true, force: true })
    cpSync(p.plansDir, `${p.plansTo}.tmp`, { recursive: true })
    renameSync(`${p.plansTo}.tmp`, p.plansTo)
  }
  rmSync(p.tmpFile, { force: true })
  db.exec(`VACUUM INTO '${p.tmpFile.replace(/'/g, "''")}'`)
  const snap = new DatabaseSync(p.tmpFile)
  let ok = ''
  try {
    ok = String((snap.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check)
  } finally {
    snap.close()
  }
  if (ok !== 'ok') {
    unlinkSync(p.tmpFile)
    throw new Error(`integrity_check gagal (${ok}), salinan dibuang`)
  }
  renameSync(p.tmpFile, p.file)
  prune(p.backupDir, /^netmap-\d{8}\.db$/)
  prune(p.backupDir, /^plans-\d{8}$/)
  return p.file
}

export function backupAsync(day = defaultDay()): Promise<string | null> {
  const p = backupPaths(day)
  if (existsSync(p.file)) return Promise.resolve(null)
  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false
    const done = (err: Error | null, value?: string | null) => {
      if (settled) return
      settled = true
      if (err) rejectPromise(err)
      else resolvePromise(value ?? null)
    }
    const worker = new Worker(new URL('./backupWorker.ts', import.meta.url), { workerData: p })
    worker.once('message', (msg: { ok?: boolean; file?: string | null; error?: string }) => {
      if (msg?.ok) done(null, msg.file ?? null)
      else done(new Error(msg?.error || 'backup worker gagal'))
    })
    worker.once('error', (err) => done(err instanceof Error ? err : new Error(String(err))))
    worker.once('exit', (code) => {
      if (!settled) done(new Error(`backup worker berhenti dengan kode ${code}`))
    })
  })
}

export function backup(): ServerPlugin {
  return {
    name: 'netmap-backup',
    install(server) {
      let running = false
      const run = () => {
        if (running) return
        running = true
        void backupAsync()
          .then((f) => {
            if (f) {
              server.config.logger.info(`netmap: backup ${f}`)
              audit(null, 'backup', basename(f))
            }
          })
          .catch((e) => {
            server.config.logger.error(`netmap: backup gagal: ${e}`)
            audit(null, 'backup.gagal', null, String(e))
          })
          .finally(() => {
            running = false
          })
      }
      const first = setTimeout(run, 10_000)
      const timer = setInterval(run, 3_600_000) // dicek tiap jam, dibuat sekali per hari
      server.httpServer?.on('close', () => { clearTimeout(first); clearInterval(timer) })
    },
  }
}
