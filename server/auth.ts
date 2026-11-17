import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerHost, ServerPlugin } from './host.ts'
import { db } from './db.ts'

// Login + peran. Pengguna dan sesi di SQLite (sesi bertahan saat server restart).
// viewer = lihat & laporan, editor = ubah peta & simpan versi, admin = + pengguna & kembalikan versi.
export type Role = 'viewer' | 'editor' | 'admin'
export const ROLES: Role[] = ['viewer', 'editor', 'admin']
export interface User { id: number; username: string; name: string; role: Role }
const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2 }
export const can = (u: User | null | undefined, role: Role) => !!u && RANK[u.role] >= RANK[role]

const SESSION_MS = 7 * 86400_000
const COOKIE = 'netmap_sid'

// ---- Kata sandi: scrypt bawaan node:crypto, format "scrypt$<salt hex>$<hash hex>"
export function hashPass(pass: string) {
  const salt = randomBytes(16)
  return `scrypt$${salt.toString('hex')}$${scryptSync(pass, salt, 32).toString('hex')}`
}
function checkPass(pass: string, stored: string) {
  const [alg, salt, hash] = stored.split('$')
  if (alg !== 'scrypt' || !salt || !hash) return false
  const a = scryptSync(pass, Buffer.from(salt, 'hex'), 32), b = Buffer.from(hash, 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}
const DUMMY = hashPass(randomBytes(8).toString('hex')) // pengguna tak dikenal tetap dihitung scrypt: waktu respons sama

// ---- Pengguna
const USERNAME = /^[a-z0-9._-]{2,32}$/i
export function validUser(username: string, name: string, role: string, pass?: string): string | null {
  if (!USERNAME.test(username)) return 'Username 2–32 karakter: huruf, angka, titik, minus, garis bawah'
  if (!name.trim() || name.length > 60) return 'Nama wajib, maks 60 karakter'
  if (!ROLES.includes(role as Role)) return 'Peran tidak dikenal'
  if (pass !== undefined && pass.length < 8) return 'Kata sandi minimal 8 karakter'
  return null
}
const revokeHooks: ((id: number) => void)[] = []
/** Dipanggil saat sesi satu pengguna tidak boleh hidup lagi (nonaktif, ganti peran, ganti sandi): socket yang sudah terbuka ikut ditutup. */
export const onRevoke = (fn: (id: number) => void) => void revokeHooks.push(fn)
const revoke = (id: number) => { for (const fn of revokeHooks) fn(id) }
export const users = {
  count: () => Number((db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n),
  list: () => db.prepare('SELECT id, username, name, role, disabled, created FROM users ORDER BY username').all() as unknown as (User & { disabled: number; created: number })[],
  add: (username: string, name: string, role: Role, pass: string) => Number(db.prepare('INSERT INTO users (username, name, role, hash, created) VALUES (?, ?, ?, ?, ?)').run(username, name.trim(), role, hashPass(pass), Date.now()).lastInsertRowid),
  setPass: (id: number, pass: string) => { db.prepare('UPDATE users SET hash = ? WHERE id = ?').run(hashPass(pass), id); db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); revoke(id) },
  setRole: (id: number, role: Role) => { db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id); revoke(id) },
  setDisabled: (id: number, off: boolean) => { db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(off ? 1 : 0, id); if (off) { db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); revoke(id) } },
  remove: (id: number) => { db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); db.prepare('DELETE FROM users WHERE id = ?').run(id); revoke(id) },
  byName: (username: string) => db.prepare('SELECT * FROM users WHERE username = ?').get(username) as (User & { hash: string; disabled: number }) | undefined,
  admins: () => Number((db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled = 0").get() as { n: number }).n),
}

// Pengguna pertama: admin dari NETMAP_USER/NETMAP_PASS (kredensial lama .env.local)
export function bootstrapAdmin(user?: string, pass?: string) {
  if (users.count()) return
  if (!user || !pass) throw new Error('Belum ada pengguna: isi NETMAP_USER dan NETMAP_PASS (admin pertama)')
  users.add(user, user, 'admin', pass)
}

// ---- Sesi: cookie berisi token acak, database hanya menyimpan sha256-nya
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const sidOf = (req: IncomingMessage) => /(?:^|;\s*)netmap_sid=([0-9a-f]{48})/.exec(req.headers.cookie ?? '')?.[1]
export function userOf(req: IncomingMessage): User | null {
  const sid = sidOf(req)
  if (!sid) return null
  return (db.prepare('SELECT u.id, u.username, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.sid = ? AND s.expires > ? AND u.disabled = 0').get(sha(sid), Date.now()) as User | undefined) ?? null
}
export const reqUser = (req: IncomingMessage) => (req as IncomingMessage & { user?: User | null }).user ?? null

// ---- Batas login gagal per 15 menit (di memori): 10 per username, 50 per IP (di balik proxy banyak orang bisa berbagi satu IP)
const WINDOW = 15 * 60_000
const fails = new Map<string, { n: number; until: number }>()
const blocked = (k: string) => { const f = fails.get(k); return !!f && f.until > Date.now() && f.n >= (k.startsWith('ip:') ? 50 : 10) }
const fail = (k: string) => { const f = fails.get(k), now = Date.now(); fails.set(k, f && f.until > now ? { n: f.n + 1, until: f.until } : { n: 1, until: now + WINDOW }) }
export const clientIp = (req: IncomingMessage) => String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket.remoteAddress || '?'

// ---- HTML kecil untuk halaman server (login, akun, admin)
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const page = (title: string, body: string) => `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#f1f3f5;color:#212529}main{max-width:760px;margin:0 auto;padding:24px 16px}form.box{display:flex;flex-direction:column;gap:10px;width:260px;margin:12vh auto}input,select,button{padding:8px;font-size:14px;border:1px solid #bbb;border-radius:6px;background:#fff}button{cursor:pointer;font-weight:600}.err{color:#c92a2a}.ok{color:#2b8a3e}table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden}td,th{padding:8px;border-bottom:1px solid #e9ecef;text-align:left;font-size:14px;vertical-align:middle}td form{display:inline-flex;gap:4px;margin:2px 0}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}a{color:#1c7ed6}.muted{color:#868e96}</style></head><body>${body}</body></html>`
const loginPage = (err: string) => page('Masuk', `<form class="box" method="post" action="/login"><h3 style="margin:0">Peta Jaringan Kampus</h3>${err ? `<p class="err" style="margin:0">${esc(err)}</p>` : ''}<input name="user" placeholder="User" autocomplete="username" autofocus required><input name="pass" type="password" placeholder="Password" autocomplete="current-password" required><button>Masuk</button></form>`)
const html = (res: ServerResponse, code: number, body: string) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' }); res.end(body) }
const redirect = (res: ServerResponse, to: string, cookie?: string) => { res.writeHead(303, { location: to, ...(cookie ? { 'set-cookie': cookie } : {}) }); res.end() }
const form = (req: IncomingMessage) => new Promise<URLSearchParams>((done) => {
  let b = ''
  req.on('data', (c) => { b += c; if (b.length > 4000) req.destroy() })
  req.on('end', () => done(new URLSearchParams(b)))
})

// Halaman akun (semua pengguna): ganti kata sandi sendiri
function accountPage(u: User, msg = '', ok = false) {
  return page('Akun', `<main><p><a href="/">← Peta</a></p><h2>Akun</h2><p>${esc(u.name)} (<b>${esc(u.username)}</b>), peran <b>${u.role}</b></p>
${msg ? `<p class="${ok ? 'ok' : 'err'}">${esc(msg)}</p>` : ''}<form method="post" action="/account" class="row"><input name="old" type="password" placeholder="Kata sandi sekarang" autocomplete="current-password" required><input name="pass" type="password" placeholder="Kata sandi baru (min. 8)" autocomplete="new-password" required><button>Ganti kata sandi</button></form>
<p class="muted">Setelah diganti, semua sesi akun ini keluar.</p></main>`)
}

// Halaman admin: daftar pengguna, tambah, ubah peran, reset sandi, nonaktifkan, hapus
function adminPage(me: User, msg = '', ok = false) {
  const opts = (r: string) => ROLES.map((x) => `<option${x === r ? ' selected' : ''}>${x}</option>`).join('')
  const rows = users.list().map((u) => `<tr><td><b>${esc(u.username)}</b><br><span class="muted">${esc(u.name)}</span></td>
<td><form method="post" action="/admin"><input type="hidden" name="op" value="role"><input type="hidden" name="id" value="${u.id}"><select name="role">${opts(u.role)}</select><button>Simpan</button></form></td>
<td><form method="post" action="/admin"><input type="hidden" name="op" value="pass"><input type="hidden" name="id" value="${u.id}"><input name="pass" type="password" placeholder="Sandi baru" autocomplete="new-password" size="10" required><button>Reset</button></form></td>
<td><form method="post" action="/admin"><input type="hidden" name="op" value="${u.disabled ? 'enable' : 'disable'}"><input type="hidden" name="id" value="${u.id}"><button${u.id === me.id ? ' disabled' : ''}>${u.disabled ? 'Aktifkan' : 'Nonaktifkan'}</button></form></td>
<td><form method="post" action="/admin" onsubmit="return confirm('Hapus pengguna ${esc(u.username)}? Tidak bisa dibatalkan.')"><input type="hidden" name="op" value="delete"><input type="hidden" name="id" value="${u.id}"><button${u.id === me.id ? ' disabled' : ''}>Hapus</button></form></td></tr>`).join('')
  return page('Pengguna', `<main><p><a href="/">← Peta</a></p><h2>Pengguna</h2>${msg ? `<p class="${ok ? 'ok' : 'err'}">${esc(msg)}</p>` : ''}
<form method="post" action="/admin" class="row"><input type="hidden" name="op" value="add"><input name="username" placeholder="username" required><input name="name" placeholder="Nama tampil" required><select name="role">${opts('editor')}</select><input name="pass" type="password" placeholder="Sandi (min. 8)" autocomplete="new-password" required><button>Tambah</button></form>
<p class="muted">viewer: lihat & laporan · editor: ubah peta, simpan versi · admin: + pengguna, kembalikan versi</p>
<table><tr><th>Pengguna</th><th>Peran</th><th>Kata sandi</th><th>Status</th><th>Hapus</th></tr>${rows}</table></main>`)
}

function adminAction(f: URLSearchParams, me: User): [string, boolean] {
  const id = Number(f.get('id')), op = f.get('op')
  const target = users.list().find((u) => u.id === id)
  if (op === 'add') {
    const username = f.get('username') ?? '', name = f.get('name') ?? '', role = f.get('role') ?? '', pass = f.get('pass') ?? ''
    const err = validUser(username, name, role, pass)
    if (err) return [err, false]
    if (users.byName(username)) return ['Username sudah dipakai', false]
    users.add(username, name, role as Role, pass)
    return [`Pengguna ${username} ditambahkan`, true]
  }
  if (!target) return ['Pengguna tidak ada', false]
  // Jangan sampai tidak ada admin aktif yang tersisa
  const lastAdmin = target.role === 'admin' && !target.disabled && users.admins() <= 1
  if (op === 'role') {
    const role = f.get('role') as Role
    if (!ROLES.includes(role)) return ['Peran tidak dikenal', false]
    if (lastAdmin && role !== 'admin') return ['Harus ada minimal satu admin aktif', false]
    users.setRole(id, role); return [`Peran ${target.username} = ${role}`, true]
  }
  if (op === 'pass') {
    const pass = f.get('pass') ?? ''
    if (pass.length < 8) return ['Kata sandi minimal 8 karakter', false]
    users.setPass(id, pass); return [`Kata sandi ${target.username} diganti`, true]
  }
  if (op === 'disable' || op === 'enable') {
    if (op === 'disable' && (id === me.id || lastAdmin)) return ['Tidak bisa menonaktifkan akun ini', false]
    users.setDisabled(id, op === 'disable'); return [`${target.username} ${op === 'disable' ? 'dinonaktifkan' : 'diaktifkan'}`, true]
  }
  if (op === 'delete') {
    if (id === me.id) return ['Tidak bisa menghapus akun sendiri', false]
    if (lastAdmin) return ['Harus ada minimal satu admin aktif', false]
    users.remove(id); return [`Pengguna ${target.username} dihapus`, true]
  }
  return ['Aksi tidak dikenal', false]
}


// Gerbang: semua halaman, data, API, dan WebSocket /collab hanya untuk yang login.
// Pengecualian: /healthz, dan /api/probe/* yang memakai token probe sendiri (lihat monitor.ts).
export function auth(env: { NETMAP_USER?: string; NETMAP_PASS?: string }): ServerPlugin {
  const guard = (server: ServerHost) => {
    bootstrapAdmin(env.NETMAP_USER, env.NETMAP_PASS)
    db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now())
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? '/').split('?')[0]
      if (path === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return void res.end('ok') }
      if (path.startsWith('/api/probe/')) return next()
      // Permintaan yang mengubah sesuatu harus dari situs ini sendiri (cookie SameSite=Strict + cek Origin)
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin) {
        let host = ''
        try { host = new URL(req.headers.origin).host } catch { /* Origin rusak */ }
        if (host !== req.headers.host) { res.writeHead(403); return void res.end('Origin ditolak') }
      }
      if (path === '/logout') {
        const sid = sidOf(req); if (sid) db.prepare('DELETE FROM sessions WHERE sid = ?').run(sha(sid))
        return redirect(res, '/login', `${COOKIE}=; Path=/; Max-Age=0`)
      }
      if (path === '/login' && req.method === 'POST') {
        void form(req).then((f) => setTimeout(() => { // jeda 1 detik = pelan untuk tebak-tebakan
          const name = (f.get('user') ?? '').slice(0, 64), ip = clientIp(req)
          if (blocked(`ip:${ip}`) || blocked(`u:${name.toLowerCase()}`)) return html(res, 429, loginPage('Terlalu banyak percobaan. Coba lagi 15 menit lagi.'))
          const u = users.byName(name)
          const good = checkPass(f.get('pass') ?? '', u?.hash ?? DUMMY) && !!u && !u.disabled
          if (!good) { fail(`ip:${ip}`); fail(`u:${name.toLowerCase()}`); return html(res, 401, loginPage('User atau password salah')) }
          const sid = randomBytes(24).toString('hex'), now = Date.now()
          db.prepare('INSERT INTO sessions (sid, user_id, created, expires) VALUES (?, ?, ?, ?)').run(sha(sid), u.id, now, now + SESSION_MS)
          fails.delete(`u:${name.toLowerCase()}`)
          const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
          redirect(res, '/', `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${secure}`)
        }, 1000))
        return
      }
      const user = userOf(req)
      ;(req as IncomingMessage & { user?: User | null }).user = user
      if (user) {
        if (path === '/login') return redirect(res, '/')
        if (path === '/api/me') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return void res.end(JSON.stringify(user)) }
        if (path === '/account') {
          if (req.method !== 'POST') return html(res, 200, accountPage(user))
          return void form(req).then((f) => {
            const full = users.byName(user.username)!
            if (!checkPass(f.get('old') ?? '', full.hash)) return html(res, 400, accountPage(user, 'Kata sandi sekarang salah'))
            const pass = f.get('pass') ?? ''
            if (pass.length < 8) return html(res, 400, accountPage(user, 'Kata sandi minimal 8 karakter'))
            users.setPass(user.id, pass)
            redirect(res, '/login', `${COOKIE}=; Path=/; Max-Age=0`)
          })
        }
        if (path === '/admin') {
          if (!can(user, 'admin')) return html(res, 403, page('Ditolak', '<main><p>Hanya admin. <a href="/">Kembali</a></p></main>'))
          if (req.method !== 'POST') return html(res, 200, adminPage(user))
          return void form(req).then((f) => { const [msg, ok] = adminAction(f, user); html(res, ok ? 200 : 400, adminPage(user, msg, ok)) })
        }
        return next()
      }
      if (path === '/login') return html(res, 200, loginPage(''))
      if (req.method === 'GET' && req.headers.accept?.includes('text/html')) return redirect(res, '/login')
      res.writeHead(401); res.end('Unauthorized')
    })
    // WebSocket kolaborasi: tolak tanpa sesi (didaftarkan lebih dulu dari handler collab), simpan pengguna di req
    server.httpServer?.prependListener('upgrade', (req: IncomingMessage, socket: import('node:stream').Duplex) => {
      if (!req.url?.startsWith('/collab')) return
      const user = userOf(req)
      if (!user) return void socket.destroy()
      ;(req as IncomingMessage & { user?: User | null }).user = user
    })
  }
  return { name: 'netmap-auth', install: guard }
}
