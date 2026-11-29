import { createHash, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto'
import { isIPv4 } from 'node:net'
import { promisify } from 'node:util'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerHost, ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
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
// hashPass tetap sinkron: hanya dipakai CLI/seed dan users.add/setPass (jarang, bukan jalur login); jalur login/akun memakai versi async
const scryptAsync = promisify(scrypt) as (pass: string, salt: Buffer, len: number) => Promise<Buffer>
async function checkPass(pass: string, stored: string) {
  const [alg, salt, hash] = stored.split('$')
  if (alg !== 'scrypt' || !salt || !hash) return false
  const a = await scryptAsync(pass, Buffer.from(salt, 'hex'), 32), b = Buffer.from(hash, 'hex')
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
// Alamat loopback/privat (127/8, ::1, 10/8, 172.16/12, 192.168/16, fc00::/7), termasuk bentuk ::ffff:a.b.c.d
export function isPrivateAddr(addr: string) {
  const a = addr.toLowerCase().replace(/^::ffff:/, '')
  if (isIPv4(a)) { const [x, y] = a.split('.').map(Number); return x === 127 || x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) }
  return a === '::1' || /^f[cd][0-9a-f]{2}:/.test(a)
}
// x-forwarded-for hanya dipercaya bila peer soket adalah proxy lokal/privat; NETMAP_TRUST_PROXY=1 selalu percaya, =0 tidak pernah (kalau tidak, header palsu melewati batas 50/IP)
export function clientIp(req: Pick<IncomingMessage, 'headers' | 'socket'>) {
  const peer = req.socket.remoteAddress ?? '', mode = process.env.NETMAP_TRUST_PROXY
  const trust = mode === '1' || (mode !== '0' && isPrivateAddr(peer))
  return (trust && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || peer || '?'
}

// ---- Validasi returnTo: hanya path relatif lokal, mempertahankan query string, bebas open-redirect dan loop login
export function safeReturnTo(raw: string | null | undefined): string {
  if (!raw) return '/'
  const s = raw.trim()
  if (!s || s.length > 512 || !s.startsWith('/') || s.startsWith('//') || /[\x00-\x1f\x7f\\]/.test(s)) return '/'
  try {
    const u = new URL(s, 'http://local.invalid')
    if (u.origin !== 'http://local.invalid') return '/'
    if (!u.pathname.startsWith('/') || u.pathname.startsWith('//')) return '/'
    if (/^\/(login|logout)(\/|$)/.test(u.pathname)) return '/'
    return `${u.pathname}${u.search}`
  } catch {
    return '/'
  }
}

// ---- HTML kecil untuk halaman server (login, akun, admin)
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const ICONS = ['/favicon.svg', '/favicon.ico', '/apple-touch-icon.png', '/fonts/plus-jakarta-sans.woff2'] // aset publik: boleh diambil sebelum login
const page = (title: string, body: string) => `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="theme-color" content="#2558C8"><title>${esc(title)} · NetTwin Kampus</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script>try{var t=localStorage.getItem('netmap-theme');if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}</script>
<style>@font-face{font-family:'Plus Jakarta Sans';src:url(/fonts/plus-jakarta-sans.woff2) format('woff2');font-weight:200 800;font-display:swap}:root{--bg:#FFFFFF;--card:#FFFFFF;--fg:#0B1324;--muted:#4B5875;--line:#DCE4F2;--line2:#7783A0;--acc:#2558C8;--acc2:#1E49A8;--err:#B8283A;--ok:#0B7550;--field:#FFFFFF;--hover:#F4F7FC;--ph:#56627D;--chip:#F4F7FC;--chipadm:#E3EBFA;--chipon:#E2F2EB;--chipoff:#FBE6E9;--avbg:#E3EBFA;--pop:#FFFFFF;--ring:rgb(37 88 200/.22);--cta:#E4F74E;--ctah:#D4E83B;--oncta:#0B1324;--ctab:rgb(11 19 36/.12);--hero:linear-gradient(180deg,#0A1E46 0%,#2558C8 48%,#DCE6FA 85%,#FFFFFF 100%);color-scheme:light}
.dark{--bg:#070D19;--card:#0F182B;--fg:#F1F5FC;--muted:#95A5C6;--line:#223254;--line2:#5E6E90;--acc:#3B6FE0;--acc2:#6FA0FF;--err:#F87171;--ok:#34D399;--field:#070D19;--hover:#17243F;--ph:#8394B6;--chip:#17243F;--chipadm:#14244A;--chipon:#0E2A24;--chipoff:#2E1520;--avbg:#14244A;--pop:#0F182B;--ring:rgb(111 160 255/.28);--cta:#D9EE46;--ctah:#E4F75C;--oncta:#070D19;--ctab:transparent;--hero:linear-gradient(180deg,#040914 0%,#163880 48%,#0D1B38 85%,#070D19 100%);color-scheme:dark}
*{box-sizing:border-box}html,body{overflow-x:clip}body{font:14px/1.5 'Plus Jakarta Sans Variable','Plus Jakarta Sans',system-ui,sans-serif;margin:0;background:var(--bg);color:var(--fg);-webkit-font-smoothing:antialiased}main{max-width:960px;margin:0 auto;padding:32px 16px}h2{font-size:20px;line-height:1.3;margin:12px 0 16px}
form.box{width:min(360px,calc(100% - 32px));margin:14vh auto 0;padding:28px 24px;background:var(--card);border-radius:14px;border:1px solid var(--line)}form.box img{width:40px;height:40px;display:block}form.box h1{font-size:20px;line-height:1.3;margin:14px 0 2px}form.box p{margin:0 0 16px}form.box label{display:block;font-size:12px;font-weight:600;color:var(--muted);margin-top:12px}form.box input{margin-top:4px}form.box button{width:100%;margin-top:20px}
input,select,button{font:inherit;font-size:14px;min-height:36px;padding:6px 10px;border:1px solid var(--line2);border-radius:8px;background:var(--field);color:var(--fg)}form.box input{width:100%}input::placeholder{color:var(--ph)}input:focus,select:focus{outline:none;border-color:var(--acc);box-shadow:0 0 0 3px var(--ring)}button:focus-visible,a:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
button{cursor:pointer;font-weight:600;transition:background-color .15s,border-color .15s,transform .15s}button:hover:not(:disabled){background:var(--hover)}button:active:not(:disabled){transform:scale(.98)}button:disabled{opacity:.5;cursor:default}form.row>button:last-child,.add button{background:var(--acc);border-color:var(--acc);color:#FFFFFF}form.row>button:last-child:hover:not(:disabled),.add button:hover:not(:disabled){opacity:.9;background:var(--acc);border-color:var(--acc)}form.box button{background:var(--cta);border-color:var(--ctab);color:var(--oncta);box-shadow:none}form.box button:hover:not(:disabled){background:var(--ctah);border-color:var(--ctab)}main.hero{position:relative;isolation:isolate;max-width:none;min-height:100dvh;margin:0;padding:14vh 16px 32px;background:var(--hero)}main.hero::after{content:'';position:absolute;inset:0;z-index:-1;pointer-events:none;opacity:.025;background-image:url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.8' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")}main.hero form.box{margin:0 auto;box-shadow:0 24px 48px -12px rgb(4 9 20/.45)}
.err{color:var(--err);font-weight:500}.ok{color:var(--ok);font-weight:500}table{width:100%;border-collapse:collapse;background:var(--card);border-radius:12px;overflow:hidden;border:1px solid var(--line)}th{font-size:12px;font-weight:600;color:var(--muted)}td,th{padding:10px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}tr:last-child td{border-bottom:0}td form{display:inline-flex;gap:6px;margin:2px 0}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px}.row>input{flex:1 1 140px;min-width:0}a{color:var(--acc2);text-decoration-color:var(--line2);text-underline-offset:3px}.muted{color:var(--muted);font-size:13px}.w{font-weight:600}@media(max-width:640px){.card.flush{overflow-x:auto}table{min-width:560px}details.more .pop{right:0}}.card{background:var(--card);border-radius:12px;border:1px solid var(--line);padding:16px;margin-bottom:16px}.card h3{font-size:13px;margin:0 0 12px}.card.flush{padding:0}.card.flush table{overflow:visible;border:0}.top{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-bottom:4px}.top h2{margin:0}.add{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;align-items:end}.add label{font-size:12px;font-weight:600;color:var(--muted)}.add input,.add select{width:100%;margin-top:4px}
.who{display:flex;align-items:center;gap:10px}.av{display:grid;place-items:center;flex:none;width:32px;height:32px;border-radius:50%;background:var(--avbg);color:var(--acc2);font-weight:600;font-size:13px;text-transform:uppercase}.chip{display:inline-block;padding:1px 8px;border-radius:6px;font-size:12px;font-weight:600;background:var(--chip);color:var(--muted)}.chip.admin{background:var(--chipadm);color:var(--acc2)}.chip.on{background:var(--chipon);color:var(--ok)}.chip.off{background:var(--chipoff);color:var(--err)}
details.more{position:relative}details.more summary{cursor:pointer;list-style:none;display:inline-block;padding:6px 10px;border:1px solid var(--line2);border-radius:8px;font-weight:600;background:var(--field)}details.more summary::-webkit-details-marker{display:none}details.more[open] summary{background:var(--hover)}details.more .pop{position:absolute;right:0;z-index:5;margin-top:6px;width:260px;padding:12px;background:var(--pop);border-radius:12px;border:1px solid var(--line);display:flex;flex-direction:column;gap:10px}details.more .pop form{display:flex;gap:6px;margin:0}details.more .pop input{flex:1;min-width:0}button.danger{color:var(--err);border-color:var(--err)}@media(prefers-reduced-motion:reduce){*{transition:none!important}}</style></head><body>${body}</body></html>`
const loginPage = (err: string, returnTo = '/') => {
  const safe = safeReturnTo(returnTo)
  const hidden = safe !== '/' ? `<input type="hidden" name="returnTo" value="${esc(safe)}">` : ''
  return page('Masuk', `<main class="hero"><form class="box" method="post" action="/login" toolname="login" tooldescription="Sign in to NetTwin Kampus with username and password.">${hidden}<img src="/favicon.svg" alt=""><h1>NetTwin Kampus</h1><p class="muted">Masuk untuk membuka pemantauan jaringan kampus.</p>${err ? `<p class="err" role="alert">${esc(err)}</p>` : ''}<label>User<input name="user" autocomplete="username" autofocus required></label><label>Password<input name="pass" type="password" autocomplete="current-password" required></label><button>Masuk</button></form></main>`)
}
const html = (res: ServerResponse, code: number, body: string) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' }); res.end(body) }
const fail500 = (res: ServerResponse, e: unknown) => { console.error('netmap: auth', e); if (!res.headersSent) { res.writeHead(500, { 'content-type': 'text/plain' }) } res.end('Kesalahan server') }
const redirect = (res: ServerResponse, to: string, cookie?: string) => { res.writeHead(303, { location: to, ...(cookie ? { 'set-cookie': cookie } : {}) }); res.end() }
const form = (req: IncomingMessage) => new Promise<URLSearchParams>((done) => {
  let b = ''
  req.on('data', (c) => { b += c; if (b.length > 4000) req.destroy() })
  req.on('end', () => done(new URLSearchParams(b)))
  req.on('close', () => done(new URLSearchParams())) // dibuang di tengah jalan (terlalu besar): tetap selesai, tidak menggantung
})

// Halaman akun (semua pengguna): ganti kata sandi sendiri
function accountPage(u: User, msg = '', ok = false) {
  return page('Akun', `<main><p><a href="/">← Peta</a></p><h2>Akun</h2><p>${esc(u.name)} (<span class="w">${esc(u.username)}</span>), peran <span class="w">${u.role}</span></p>
${msg ? `<p class="${ok ? 'ok' : 'err'}">${esc(msg)}</p>` : ''}<form method="post" action="/account" class="row" toolname="change_password" tooldescription="Change the current user's password."><input name="old" type="password" aria-label="Kata sandi sekarang" placeholder="Kata sandi sekarang" autocomplete="current-password" required><input name="pass" type="password" aria-label="Kata sandi baru (minimal 8 karakter)" placeholder="Kata sandi baru (min. 8)" autocomplete="new-password" required><button>Ganti kata sandi</button></form>
<p class="muted">Setelah diganti, semua sesi akun ini keluar.</p></main>`)
}

// Halaman admin: daftar pengguna, tambah, ubah peran, reset sandi, nonaktifkan, hapus
function adminPage(me: User, msg = '', ok = false) {
  const opts = (r: string) => ROLES.map((x) => `<option${x === r ? ' selected' : ''}>${x}</option>`).join('')
  const list = users.list()
  const rows = list.map((u) => {
    const self = u.id === me.id
    const hid = (op: string) => `<input type="hidden" name="op" value="${op}"><input type="hidden" name="id" value="${u.id}">`
    return `<tr><td><div class="who"><span class="av" aria-hidden="true">${esc(u.username.slice(0, 1))}</span><div><span class="w">${esc(u.username)}</span>${self ? ' <span class="chip">Anda</span>' : ''}<br><span class="muted">${esc(u.name)}</span></div></div></td>
<td><form method="post" action="/admin" toolname="admin_set_user_role" tooldescription="Change a user's role (viewer, editor, admin)." style="display:flex;gap:6px;margin:0">${hid('role')}<select name="role" aria-label="Peran ${esc(u.username)}">${opts(u.role)}</select><button>Simpan</button></form></td>
<td><span class="chip ${u.disabled ? 'off' : 'on'}">${u.disabled ? 'Nonaktif' : 'Aktif'}</span></td>
<td style="text-align:right"><details class="more"><summary>Kelola</summary><div class="pop">
<form method="post" action="/admin" toolname="admin_reset_user_password" tooldescription="Reset a user's password.">${hid('pass')}<input name="pass" type="password" placeholder="Sandi baru (min. 8)" autocomplete="new-password" aria-label="Sandi baru ${esc(u.username)}" required><button>Reset</button></form>
<form method="post" action="/admin" toolname="admin_toggle_user_status" tooldescription="Enable or disable a user account.">${hid(u.disabled ? 'enable' : 'disable')}<button${self ? ' disabled' : ''} style="flex:1">${u.disabled ? 'Aktifkan akun' : 'Nonaktifkan akun'}</button></form>
<form method="post" action="/admin" toolname="admin_delete_user" tooldescription="Permanently delete a user account." onsubmit="return confirm('Hapus pengguna ${esc(u.username)}? Tidak bisa dibatalkan.')">${hid('delete')}<button class="danger"${self ? ' disabled' : ''} style="flex:1">Hapus pengguna</button></form>
</div></details></td></tr>`
  }).join('')
  return page('Pengguna', `<main><p><a href="/">← Kembali ke peta</a></p>
<div class="top"><h2>Pengguna</h2><span class="muted">${list.length} akun</span></div>
${msg ? `<p class="${ok ? 'ok' : 'err'}" role="status">${esc(msg)}</p>` : ''}
<form method="post" action="/admin" class="card" toolname="admin_add_user" tooldescription="Create a new user account with username, display name, role, and password."><h3>Tambah pengguna</h3><input type="hidden" name="op" value="add"><div class="add">
<label>Username<input name="username" autocomplete="off" required></label><label>Nama tampil<input name="name" required></label><label>Peran<select name="role">${opts('editor')}</select></label><label>Sandi (min. 8)<input name="pass" type="password" autocomplete="new-password" required></label><button>Tambah</button></div>
<p class="muted" style="margin:12px 0 0">viewer: lihat dan laporan. editor: ubah peta, simpan versi. admin: ditambah kelola pengguna dan kembalikan versi.</p></form>
<div class="card flush"><table><tr><th>Pengguna</th><th>Peran</th><th>Status</th><th></th></tr>${rows}</table></div></main>`)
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
    audit(me, 'pengguna.tambah', username, role)
    return [`Pengguna ${username} ditambahkan`, true]
  }
  if (!target) return ['Pengguna tidak ada', false]
  // Jangan sampai tidak ada admin aktif yang tersisa
  const lastAdmin = target.role === 'admin' && !target.disabled && users.admins() <= 1
  if (op === 'role') {
    const role = f.get('role') as Role
    if (!ROLES.includes(role)) return ['Peran tidak dikenal', false]
    if (lastAdmin && role !== 'admin') return ['Harus ada minimal satu admin aktif', false]
    users.setRole(id, role); audit(me, 'pengguna.peran', target.username, `${target.role} → ${role}`); return [`Peran ${target.username} = ${role}`, true]
  }
  if (op === 'pass') {
    const pass = f.get('pass') ?? ''
    if (pass.length < 8) return ['Kata sandi minimal 8 karakter', false]
    users.setPass(id, pass); audit(me, 'pengguna.sandi', target.username); return [`Kata sandi ${target.username} diganti`, true]
  }
  if (op === 'disable' || op === 'enable') {
    if (op === 'disable' && (id === me.id || lastAdmin)) return ['Tidak bisa menonaktifkan akun ini', false]
    users.setDisabled(id, op === 'disable'); audit(me, op === 'disable' ? 'pengguna.nonaktif' : 'pengguna.aktif', target.username); return [`${target.username} ${op === 'disable' ? 'dinonaktifkan' : 'diaktifkan'}`, true]
  }
  if (op === 'delete') {
    if (id === me.id) return ['Tidak bisa menghapus akun sendiri', false]
    if (lastAdmin) return ['Harus ada minimal satu admin aktif', false]
    users.remove(id); audit(me, 'pengguna.hapus', target.username); return [`Pengguna ${target.username} dihapus`, true]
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
      if (path === '/healthz') {
        try { db.prepare('SELECT 1').get(); res.writeHead(200, { 'content-type': 'text/plain' }); return void res.end('ok') } catch { res.writeHead(503, { 'content-type': 'text/plain' }); return void res.end('db error') }
      }
      if (path.startsWith('/api/probe/')) return next()
      if (ICONS.includes(path)) return next() // ikon situs boleh diambil sebelum login
      // Permintaan yang mengubah sesuatu harus dari situs ini sendiri (cookie SameSite=Strict + cek Origin)
      if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin) {
        let host = ''
        try { host = new URL(req.headers.origin).host } catch { /* Origin rusak */ }
        if (host !== req.headers.host) { res.writeHead(403); return void res.end('Origin ditolak') }
      }
      if (path === '/logout') {
        const sid = sidOf(req), who = userOf(req)
        if (sid) db.prepare('DELETE FROM sessions WHERE sid = ?').run(sha(sid))
        if (who) { revoke(who.id); audit(who, 'logout') } // socket /collab yang sudah terbuka ikut ditutup
        return redirect(res, '/login', `${COOKIE}=; Path=/; Max-Age=0`)
      }
      if (path === '/login' && req.method === 'POST') {
        void form(req).then((f) => setTimeout(async () => { // jeda 1 detik = pelan untuk tebak-tebakan
         try {
          const name = (f.get('user') ?? '').slice(0, 64), ip = clientIp(req)
          const returnTo = safeReturnTo(f.get('returnTo'))
          if (blocked(`ip:${ip}`) || blocked(`u:${name.toLowerCase()}`)) return html(res, 429, loginPage('Terlalu banyak percobaan. Coba lagi 15 menit lagi.', returnTo))
          const u = users.byName(name)
          fail(`ip:${ip}`); fail(`u:${name.toLowerCase()}`) // dihitung sebelum await: tebakan paralel tak lolos cek blocked bersamaan
          const good = (await checkPass(f.get('pass') ?? '', u?.hash ?? DUMMY)) && !!u && !u.disabled
          // Hanya username (yang berbentuk username sah, supaya sandi yang salah ketik di kolom user tidak tersimpan), tidak pernah sandi
          if (!good) { audit(USERNAME.test(name) ? name : '(tidak valid)', 'login.gagal', null, ip); return html(res, 401, loginPage('User atau password salah', returnTo)) }
          const f2 = fails.get(`ip:${ip}`); if (f2 && --f2.n <= 0) fails.delete(`ip:${ip}`) // berhasil: hitungan IP dikembalikan
          const sid = randomBytes(24).toString('hex'), now = Date.now()
          db.prepare('INSERT INTO sessions (sid, user_id, created, expires) VALUES (?, ?, ?, ?)').run(sha(sid), u.id, now, now + SESSION_MS)
          fails.delete(`u:${name.toLowerCase()}`)
          audit(u, 'login', null, ip)
          const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''
          redirect(res, returnTo, `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_MS / 1000}${secure}`)
         } catch (e) { fail500(res, e) }
        }, 1000))
        return
      }
      const user = userOf(req)
      ;(req as IncomingMessage & { user?: User | null }).user = user
      if (user) {
        if (path === '/login') {
          const rt = safeReturnTo(new URL(req.url ?? '/login', 'http://local.invalid').searchParams.get('returnTo'))
          return redirect(res, rt)
        }
        if (path === '/api/me') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return void res.end(JSON.stringify(user)) }
        if (path === '/account') {
          if (req.method !== 'POST') return html(res, 200, accountPage(user))
          return void form(req).then(async (f) => {
            const full = users.byName(user.username)!
            if (!(await checkPass(f.get('old') ?? '', full.hash))) return html(res, 400, accountPage(user, 'Kata sandi sekarang salah'))
            const pass = f.get('pass') ?? ''
            if (pass.length < 8) return html(res, 400, accountPage(user, 'Kata sandi minimal 8 karakter'))
            users.setPass(user.id, pass)
            audit(user, 'sandi.ganti')
            redirect(res, '/login', `${COOKIE}=; Path=/; Max-Age=0`)
          }).catch((e) => fail500(res, e))
        }
        if (path === '/admin') {
          if (!can(user, 'admin')) return html(res, 403, page('Ditolak', '<main><p>Hanya admin. <a href="/">Kembali</a></p></main>'))
          if (req.method !== 'POST') return html(res, 200, adminPage(user))
          return void form(req).then((f) => { const [msg, ok] = adminAction(f, user); html(res, ok ? 200 : 400, adminPage(user, msg, ok)) }).catch((e) => fail500(res, e))
        }
        return next()
      }
      if (path === '/login') {
        const rt = safeReturnTo(new URL(req.url ?? '/login', 'http://local.invalid').searchParams.get('returnTo'))
        return html(res, 200, loginPage('', rt))
      }
      if (req.method === 'GET' && req.headers.accept?.includes('text/html')) {
        const rt = safeReturnTo(req.url)
        return redirect(res, rt === '/' ? '/login' : `/login?returnTo=${encodeURIComponent(rt)}`)
      }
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
