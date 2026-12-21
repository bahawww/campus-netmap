import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, unlinkSync } from 'node:fs'
import { resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { parentPort, workerData } from 'node:worker_threads'

export interface BackupWorkerData {
  dbPath: string
  backupDir: string
  file: string
  tmpFile: string
  plansDir: string
  plansTo: string
  keep: number
}

const prune = (dir: string, re: RegExp, keep: number) =>
  readdirSync(dir)
    .filter((f) => re.test(f))
    .sort()
    .reverse()
    .slice(keep)
    .forEach((f) => rmSync(resolve(dir, f), { recursive: true, force: true }))

function runBackup(d: BackupWorkerData): string | null {
  mkdirSync(d.backupDir, { recursive: true })
  if (existsSync(d.file)) return null

  // Gambar denah disalin lebih dulu; file .db menjadi penanda selesai untuk hari itu.
  if (existsSync(d.plansDir) && !existsSync(d.plansTo)) {
    const plansTmp = `${d.plansTo}.tmp`
    rmSync(plansTmp, { recursive: true, force: true })
    cpSync(d.plansDir, plansTmp, { recursive: true })
    renameSync(plansTmp, d.plansTo)
  }

  rmSync(d.tmpFile, { force: true })
  const conn = new DatabaseSync(d.dbPath)
  try {
    conn.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
    conn.exec(`VACUUM INTO '${d.tmpFile.replace(/'/g, "''")}'`)
  } finally {
    conn.close()
  }

  const snap = new DatabaseSync(d.tmpFile)
  let ok = ''
  try {
    ok = String((snap.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check)
  } finally {
    snap.close()
  }
  if (ok !== 'ok') {
    unlinkSync(d.tmpFile)
    throw new Error(`integrity_check gagal (${ok}), salinan dibuang`)
  }

  renameSync(d.tmpFile, d.file)
  prune(d.backupDir, /^netmap-\d{8}\.db$/, d.keep)
  prune(d.backupDir, /^plans-\d{8}$/, d.keep)
  return d.file
}

try {
  const file = runBackup(workerData as BackupWorkerData)
  parentPort?.postMessage({ ok: true, file })
} catch (err) {
  const message = err instanceof Error ? err.message : String(err)
  try {
    const d = workerData as BackupWorkerData
    if (d?.tmpFile) rmSync(d.tmpFile, { force: true })
  } catch {
    // abaikan kegagalan pembersihan berkas sementara
  }
  parentPort?.postMessage({ ok: false, error: message })
}
