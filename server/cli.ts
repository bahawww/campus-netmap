// Alat admin: node server/cli.ts <perintah>
//   export                     → JSON peta (buildings, rooms, devices, links, doors) ke stdout
//   import <file.json|dir>     → ganti isi peta (server HARUS mati; versi "Sebelum impor" disimpan dulu)
//   user add <username> <viewer|editor|admin> [nama]   (kata sandi dari stdin)
//   user passwd <username>     (kata sandi dari stdin; semua sesinya keluar)
//   user list
//   backup                     → salinan database hari ini ke <data>/backup/
import { readFileSync, statSync } from 'node:fs'
import { backupNow } from './backup.ts'
import { meta } from './db.ts'
import { bindDoc, capture, counts, doc, readSeed, replaceAll, type MapData } from './doc.ts'
import { users, validUser, type Role } from './auth.ts'
import { saveVersion } from './versions.ts'

const [cmd, ...args] = process.argv.slice(2)
const die = (s: string): never => { console.error(s); process.exit(1) }
const stdin = () => readFileSync(0, 'utf8').split('\n')[0].trim()

if (cmd === 'export') {
  bindDoc('/nonexistent', console.log, true) // baca saja: compact() akan menghapus baris yang ditulis server yang sedang jalan
  process.stdout.write(JSON.stringify(capture()) + '\n')
} else if (cmd === 'import') {
  const src = args[0] ?? die('import <file.json|dir>')
  if (Date.now() - Number(meta.get('heartbeat') ?? 0) < 90_000) die('Server masih jalan. Matikan dulu (docker stop ...), lalu ulangi.')
  const data = statSync(src).isDirectory() ? readSeed(src) : JSON.parse(readFileSync(src, 'utf8')) as MapData
  if (!data || !Array.isArray(data.buildings)) die('Format tidak dikenal')
  bindDoc('/nonexistent')
  saveVersion('Sebelum impor', false)
  replaceAll(data!)
  console.log('Diimpor:', JSON.stringify(counts(capture())))
} else if (cmd === 'user' && args[0] === 'add') {
  const [, username, role, ...name] = args
  const pass = stdin()
  const err = validUser(username ?? '', name.join(' ') || username || '', role ?? '', pass)
  if (err) die(err)
  if (users.byName(username)) die('Username sudah dipakai')
  users.add(username, name.join(' ') || username, role as Role, pass)
  console.log(`Pengguna ${username} (${role}) ditambahkan`)
} else if (cmd === 'user' && args[0] === 'passwd') {
  const u = users.byName(args[1] ?? '') ?? die('Pengguna tidak ada')
  const pass = stdin()
  if (pass.length < 8) die('Kata sandi minimal 8 karakter')
  users.setPass(u.id, pass)
  console.log(`Kata sandi ${u.username} diganti`)
} else if (cmd === 'user' && args[0] === 'list') {
  for (const u of users.list()) console.log(`${u.username}\t${u.role}\t${u.disabled ? 'nonaktif' : 'aktif'}\t${u.name}`)
} else if (cmd === 'backup') {
  console.log(backupNow() ?? 'Backup hari ini sudah ada')
} else die('Perintah: export | import <src> | user add|passwd|list | backup')
// Awareness dokumen memasang timer; dihentikan supaya proses selesai sendiri (output ke pipe tidak terpotong)
;(doc as unknown as { awareness?: { destroy: () => void } }).awareness?.destroy()
