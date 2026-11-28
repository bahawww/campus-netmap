import { mkdirSync, readdirSync, unlinkSync, existsSync, renameSync, rmSync, cpSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { dataDir, db } from './db.ts'

// Backup harian: VACUUM INTO menyalin database utuh (konsisten walau sedang dipakai) ke <data>/backup/netmap-YYYYMMDD.db; simpan 14 terakhir.
// Denah lantai (<data>/plans) ikut disalin ke plans-YYYYMMDD/ dengan rotasi yang sama. Tulis ke .tmp dulu, cek integritas, baru rename.
const KEEP = 14
const prune = (dir: string, re: RegExp) => readdirSync(dir).filter((f) => re.test(f)).sort().reverse().slice(KEEP).forEach((f) => rmSync(resolve(dir, f), { recursive: true, force: true }))
export function backupNow(day = new Date().toISOString().slice(0, 10).replace(/-/g, '')) {
  const dir = resolve(dataDir, 'backup')
  mkdirSync(dir, { recursive: true })
  const file = resolve(dir, `netmap-${day}.db`)
  if (existsSync(file)) return null
  // Gambar denah dulu: file .db yang menandai "hari ini sudah selesai" ditulis terakhir
  const plans = resolve(dataDir, 'plans'), plansTo = resolve(dir, `plans-${day}`)
  if (existsSync(plans) && !existsSync(plansTo)) {
    rmSync(`${plansTo}.tmp`, { recursive: true, force: true })
    cpSync(plans, `${plansTo}.tmp`, { recursive: true })
    renameSync(`${plansTo}.tmp`, plansTo)
  }
  const tmp = `${file}.tmp`
  rmSync(tmp, { force: true })
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`)
  const snap = new DatabaseSync(tmp)
  let ok = ''
  try { ok = String((snap.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check) } finally { snap.close() }
  if (ok !== 'ok') { unlinkSync(tmp); throw new Error(`integrity_check gagal (${ok}), salinan dibuang`) }
  renameSync(tmp, file)
  prune(dir, /^netmap-\d{8}\.db$/); prune(dir, /^plans-\d{8}$/)
  return file
}

export function backup(): ServerPlugin {
  return {
    name: 'netmap-backup',
    install(server) {
      const run = () => {
        try { const f = backupNow(); if (f) { server.config.logger.info(`netmap: backup ${f}`); audit(null, 'backup', basename(f)) } } catch (e) { server.config.logger.error(`netmap: backup gagal: ${e}`); audit(null, 'backup.gagal', null, String(e)) }
      }
      const first = setTimeout(run, 10_000)
      const timer = setInterval(run, 3_600_000) // dicek tiap jam, dibuat sekali per hari
      server.httpServer?.on('close', () => { clearTimeout(first); clearInterval(timer) })
    },
  }
}
