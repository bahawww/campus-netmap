import { mkdirSync, readdirSync, unlinkSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ServerPlugin } from './host.ts'
import { dataDir, db } from './db.ts'

// Backup harian: VACUUM INTO menyalin database utuh (konsisten walau sedang dipakai) ke <data>/backup/netmap-YYYYMMDD.db; simpan 14 terakhir.
const KEEP = 14
export function backupNow(day = new Date().toISOString().slice(0, 10).replace(/-/g, '')) {
  const dir = resolve(dataDir, 'backup')
  mkdirSync(dir, { recursive: true })
  const file = resolve(dir, `netmap-${day}.db`)
  if (existsSync(file)) return null
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`)
  readdirSync(dir).filter((f) => /^netmap-\d{8}\.db$/.test(f)).sort().reverse().slice(KEEP).forEach((f) => unlinkSync(resolve(dir, f)))
  return file
}

export function backup(): ServerPlugin {
  return {
    name: 'netmap-backup',
    install(server) {
      const run = () => { try { const f = backupNow(); if (f) server.config.logger.info(`netmap: backup ${f}`) } catch (e) { server.config.logger.error(`netmap: backup gagal: ${e}`) } }
      const first = setTimeout(run, 10_000)
      const timer = setInterval(run, 3_600_000) // dicek tiap jam, dibuat sekali per hari
      server.httpServer?.on('close', () => { clearTimeout(first); clearInterval(timer) })
    },
  }
}
