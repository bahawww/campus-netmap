import { createHash, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto'
import { isIPv4 } from 'node:net'
import { promisify } from 'node:util'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerHost, ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { db, meta } from './db.ts'
import { idempotent } from './idem.ts'

// Login + peran. Pengguna dan sesi di SQLite (sesi bertahan saat server restart).
// viewer = lihat & laporan, editor = ubah peta & simpan versi, admin = + pengguna & kembalikan versi.
export type Role = 'viewer' | 'editor' | 'admin'
export const ROLES: Role[] = ['viewer', 'editor', 'admin']
export interface User { id: number; username: string; name: string; role: Role; allowedBuildings?: string[] | null }
export const DEFAULT_SITE_NAME = 'Politeknik Negeri Semarang'
const currentSiteName = () => { try { return meta.get('site_name') || DEFAULT_SITE_NAME } catch { return DEFAULT_SITE_NAME } }
const hasAllowedBuildingsCol = () => {
  try {
    return (db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).some((c) => c.name === 'allowed_buildings')
  } catch { return false }
}
const parseAllowedBuildings = (raw: unknown): string[] | null => {
  if (raw === null || raw === undefined || raw === '') return null
  let arr: unknown = raw
  if (typeof raw === 'string') {
    try { arr = JSON.parse(raw) } catch { return null }
  }
  if (!Array.isArray(arr)) return null
  const cleanList = arr.filter((s): s is string => typeof s === 'string').map((s) => s.trim()).filter((s) => s.length > 0 && s.length <= 80)
  return [...new Set(cleanList)]
}
const validateAllowedBuildings = (v: unknown): { ok: true; value: string[] | null } | { ok: false; message: string } => {
  if (v === undefined || v === null) return { ok: true, value: null }
  if (!Array.isArray(v) || v.length > 500) return { ok: false, message: 'allowedBuildings harus array string (maks 500) atau null' }
  const out: string[] = []
  for (const item of v) {
    if (typeof item !== 'string') return { ok: false, message: 'Setiap ID gedung harus string' }
    const s = item.trim()
    if (!s || s.length > 80) return { ok: false, message: 'ID gedung tidak valid (1-80 karakter)' }
    out.push(s)
  }
  return { ok: true, value: [...new Set(out)] }
}
const mapUserRow = <T extends Record<string, unknown>>(row: T): User & Omit<T, 'allowed_buildings'> => {
  const { allowed_buildings, ...rest } = row
  return { ...(rest as unknown as User & Omit<T, 'allowed_buildings'>), allowedBuildings: parseAllowedBuildings(allowed_buildings) }
}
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
  list: () => {
    const col = hasAllowedBuildingsCol()
    const rows = db.prepare(`SELECT id, username, name, role, disabled, created${col ? ', allowed_buildings' : ''} FROM users ORDER BY username`).all() as Record<string, unknown>[]
    return rows.map((r) => mapUserRow(r)) as unknown as (User & { disabled: number; created: number })[]
  },
  add: (username: string, name: string, role: Role, pass: string, allowedBuildings: string[] | null = null) => {
    if (hasAllowedBuildingsCol()) {
      const ab = allowedBuildings === null ? null : JSON.stringify(allowedBuildings)
      return Number(db.prepare('INSERT INTO users (username, name, role, hash, created, allowed_buildings) VALUES (?, ?, ?, ?, ?, ?)').run(username, name.trim(), role, hashPass(pass), Date.now(), ab).lastInsertRowid)
    }
    return Number(db.prepare('INSERT INTO users (username, name, role, hash, created) VALUES (?, ?, ?, ?, ?)').run(username, name.trim(), role, hashPass(pass), Date.now()).lastInsertRowid)
  },
  setName: (id: number, name: string) => { db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name.trim(), id) },
  setPass: (id: number, pass: string) => { db.prepare('UPDATE users SET hash = ? WHERE id = ?').run(hashPass(pass), id); db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); revoke(id) },
  setRole: (id: number, role: Role) => { db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, id); revoke(id) },
  setAllowedBuildings: (id: number, allowedBuildings: string[] | null) => {
    if (!hasAllowedBuildingsCol()) return false
    const ab = allowedBuildings === null ? null : JSON.stringify(allowedBuildings)
    db.prepare('UPDATE users SET allowed_buildings = ? WHERE id = ?').run(ab, id)
    revoke(id)
    return true
  },
  setDisabled: (id: number, off: boolean) => { db.prepare('UPDATE users SET disabled = ? WHERE id = ?').run(off ? 1 : 0, id); if (off) { db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); revoke(id) } },
  remove: (id: number) => { db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id); db.prepare('DELETE FROM users WHERE id = ?').run(id); revoke(id) },
  byName: (username: string) => {
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username) as Record<string, unknown> | undefined
    return row ? (mapUserRow(row) as unknown as (User & { hash: string; disabled: number })) : undefined
  },
  admins: () => Number((db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND disabled = 0").get() as { n: number }).n),
}

// Pengguna pertama: admin dari NETMAP_USER/NETMAP_PASS (kredensial lama .env.local)
export function bootstrapAdmin(user?: string, pass?: string) {
  if (users.count()) return
  if (!user || !pass) throw new Error('Belum ada pengguna: isi NETMAP_USER dan NETMAP_PASS (admin pertama)')
  users.add(user, user, 'admin', pass)
}

// ---- Sesi: cookie berisi token acak, database hanya menyimpan sha256-nya
export const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const sidOf = (req: IncomingMessage) => /(?:^|;\s*)netmap_sid=([0-9a-f]{48})/.exec(req.headers.cookie ?? '')?.[1]
export function userOf(req: IncomingMessage): User | null {
  const sid = sidOf(req)
  if (!sid) return null
  const col = hasAllowedBuildingsCol()
  const row = db.prepare(`SELECT u.id, u.username, u.name, u.role${col ? ', u.allowed_buildings' : ''} FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.sid = ? AND s.expires > ? AND u.disabled = 0`).get(sha(sid), Date.now()) as Record<string, unknown> | undefined
  return row ? (mapUserRow(row) as User) : null
}
// Flag Secure cookie sesi (audit S4): NETMAP_COOKIE_SECURE=1 selalu memasangnya (produksi di balik HTTPS),
// tanpa env tetap mengikuti X-Forwarded-Proto dari proxy supaya akses HTTP lokal (dev, port langsung) tetap bisa login
export const cookieSecure = (req: Pick<IncomingMessage, 'headers'>) => process.env.NETMAP_COOKIE_SECURE === '1' || req.headers['x-forwarded-proto'] === 'https'
export const reqUser = (req: IncomingMessage) => (req as IncomingMessage & { user?: User | null }).user ?? null

// ---- Batas login gagal per 15 menit (di memori): 10 per username, 50 per IP (di balik proxy banyak orang bisa berbagi satu IP)
const WINDOW = 15 * 60_000
const fails = new Map<string, { n: number; until: number }>()
const blocked = (k: string) => { const f = fails.get(k); return !!f && f.until > Date.now() && f.n >= (k.startsWith('ip:') ? 50 : 10) }
const MAX_FAILS = 10_000 // tiap username/IP baru menambah entri; tanpa pembersihan map tumbuh terus selama server hidup
const fail = (k: string) => { const f = fails.get(k), now = Date.now(); fails.set(k, f && f.until > now ? { n: f.n + 1, until: f.until } : { n: 1, until: now + WINDOW }); if (fails.size > MAX_FAILS) pruneFails(now) }
// Hapus hitungan yang jendelanya sudah lewat; mengembalikan sisa entri (dipakai test)
export function pruneFails(now = Date.now()) { for (const [k, f] of fails) if (f.until <= now) fails.delete(k); return fails.size }
export const noteFail = fail // untuk test: catat satu kegagalan tanpa lewat HTTP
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

// ---- HTML kecil untuk halaman server (login)
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const ICONS = ['/favicon.svg', '/favicon.ico', '/apple-touch-icon.png', '/fonts/inter.woff2'] // aset publik: boleh diambil sebelum login
// Logo "Cermin Kembar" ditanam langsung (bukan <img src=/favicon.svg>), supaya tidak tertahan cache browser
// yang masih menyimpan logo kubus lama. Bentuknya sama dengan public/favicon.svg dan LogoMark di src/shell/Shell.tsx.
const LOGO_PATHS = '<path d="M29.6 5.4L29.6 58.6L7.75 46L7.75 18Z"/><path fill-rule="evenodd" d="M34.4 5.4L56.25 18L56.25 46L34.4 58.6ZM39.86 45.3L50.79 39L50.79 25L39.86 18.7Z"/>'
// Tanda logo di kartu: warna logo (--logo), sama dengan file logo.
const LOGO = `<svg class="brand-logo" viewBox="0 0 64 64" width="28" height="28" aria-hidden="true" focusable="false">${LOGO_PATHS}</svg>`
// Login L3 "Cermin": garis luar logo yang sama, besar di belakang kartu. Murni hiasan, tanpa warna bawaan (stroke lewat CSS).
const MIRROR = `<svg class="mirror" viewBox="0 0 64 64" aria-hidden="true" focusable="false">${LOGO_PATHS}</svg>`
// Naikkan angka ini setiap kali ikon di public/ diganti, agar browser mengambil berkas baru.
export const ICON_V = '3'
// Token semantik (sinkron dengan app/globals.css, light-dark kiri = terang, kanan = gelap). tests/auth.test.ts membandingkan setiap nilai.
const LIGHT = '--color-canvas:#FFFFFF;--color-surface-subtle:#F5F5F5;--color-surface-hover:#F0F0F0;--color-fg:#0A0A0A;--color-fg-muted:#5C5C5C;--color-fg-subtle:#6E6E6E;--color-fg-disabled:#A3A3A3;--color-line:#E5E5E5;--color-line-input:#737373;--color-interactive:#171717;--color-focus-ring:rgb(23 23 23 / 0.18);--color-action:#171717;--color-on-action:#FFFFFF;--color-brand:#0070F3;--color-status-warn:#B25000;--color-status-warn-surface:#FDF4E6;--color-status-danger:#C81E2B;color-scheme:light'
const DARK = '--color-canvas:#000000;--color-surface-subtle:#171717;--color-surface-hover:#1F1F1F;--color-fg:#FAFAFA;--color-fg-muted:#A3A3A3;--color-fg-subtle:#8A8A8A;--color-fg-disabled:#525252;--color-line:#262626;--color-line-input:#737373;--color-interactive:#E5E5E5;--color-focus-ring:rgb(250 250 250 / 0.28);--color-action:#FAFAFA;--color-on-action:#0A0A0A;--color-brand:#3291FF;--color-status-warn:#FFB340;--color-status-warn-surface:rgb(255 159 10 / 0.12);--color-status-danger:#FF6961;color-scheme:dark'
const page = (title: string, body: string) =>
  `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)"><title>${esc(title)} - Campus NetMap</title><link rel="icon" type="image/svg+xml" href="/favicon.svg?v=${ICON_V}"><link rel="icon" href="/favicon.ico?v=${ICON_V}" sizes="48x48"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=${ICON_V}">
<script>try{localStorage.removeItem('fw.me.role')}catch(e){}try{indexedDB.deleteDatabase('netmap-offline')}catch(e){}try{var t=localStorage.getItem('netmap-theme');if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark');else if(t==='light')document.documentElement.classList.add('light')}catch(e){}</script>
<style>/* sinkron dengan token semantik di app/globals.css */
@font-face{font-family:'Inter Variable';src:url(/fonts/inter.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{${LIGHT}}
.dark{${DARK}}
@media(prefers-color-scheme:dark){:root:not(.light){${DARK}}}
*{box-sizing:border-box}html,body{overflow-x:clip}
body{display:flex;flex-direction:column;min-height:100svh;margin:0;background:var(--color-canvas);color:var(--color-fg);font:400 14px/20px 'Inter Variable',-apple-system,BlinkMacSystemFont,'Segoe UI Variable',system-ui,sans-serif;-webkit-font-smoothing:antialiased}
h1{margin:0;font-size:24px;line-height:32px;font-weight:500;letter-spacing:-.02em}p{margin:0}
input,button{font:inherit;color:inherit}button{margin:0;cursor:pointer}
button:focus-visible{outline:2px solid var(--color-interactive);outline-offset:2px}
main.login{position:relative;isolation:isolate;flex:1 0 auto;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:24px}
main.login .mirror{position:absolute;left:50%;top:50%;z-index:-1;display:block;width:auto;height:132%;aspect-ratio:1;transform:translate(-50%,-50%);fill:none;stroke:var(--color-line);stroke-width:.18;pointer-events:none}
form.box{width:min(420px,100%);margin:0;padding:40px;background:var(--color-canvas);border:1px solid var(--color-line);border-radius:16px}
form.box .brand{display:flex;align-items:center;gap:12px}form.box .brand-logo{width:28px;height:28px;display:block;flex:none;fill:var(--color-brand)}
form.box .brand-name{font-size:14px;line-height:20px;font-weight:500}
form.box .stage{display:inline-flex;align-items:center;height:20px;margin-left:auto;padding:0 8px;border-radius:980px;font-size:12px;line-height:16px;font-weight:500;background:var(--color-status-warn-surface);color:var(--color-status-warn)}form.box .stage[hidden]{display:none}
form.box h1{margin-top:32px}form.box .sub{margin-top:8px;color:var(--color-fg-muted)}
form.box .fields{display:flex;flex-direction:column;gap:20px;margin-top:32px}form.box .f{display:flex;flex-direction:column;gap:8px}
form.box label{font-size:12px;line-height:16px;font-weight:500}
form.box .pw-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
form.box .forgot{padding:0;border:0;border-radius:4px;background:none;color:var(--color-interactive);font-size:12px;line-height:16px;font-weight:400}form.box .forgot:hover{text-decoration:underline;text-underline-offset:4px}
form.box input{width:100%;height:48px;margin:0;padding:0 16px;border:1px solid var(--color-line-input);border-radius:980px;background:var(--color-canvas)}
form.box input:focus{outline:none;border-color:var(--color-interactive);box-shadow:0 0 0 3px var(--color-focus-ring)}form.box input::placeholder{color:var(--color-fg-subtle)}form.box input[aria-invalid=true]:not(:focus){border-color:var(--color-status-danger)}
form.box .pw{position:relative;display:block}form.box .pw input{padding-right:120px}
form.box .pw input[type=password]{letter-spacing:2px}form.box .pw .reveal{position:absolute;top:8px;right:4px;height:32px;padding:0 12px;border:0;border-radius:980px;background:transparent;color:var(--color-fg-muted);font-size:12px;line-height:16px;font-weight:500}form.box .pw .reveal:hover{background:var(--color-surface-hover)}
form.box .hint{padding:8px 12px;border-radius:12px;background:var(--color-surface-subtle);color:var(--color-fg-muted);font-size:12px;line-height:16px}form.box .hint[hidden]{display:none}
form.box .field-err{color:var(--color-status-danger);font-size:12px;line-height:16px;font-weight:500}
form.box button[type=submit]{height:48px;padding:0 20px;border:0;border-radius:980px;background:var(--color-action);color:var(--color-on-action);font-weight:500;transition:transform .15s}
form.box button[type=submit]:hover:not(:disabled){background:color-mix(in oklab,var(--color-action) 90%,var(--color-canvas))}form.box button[type=submit]:active:not(:disabled){background:color-mix(in oklab,var(--color-action) 75%,var(--color-canvas));transform:scale(.98)}
form.box button[type=submit]:disabled{background:var(--color-surface-subtle);color:var(--color-fg-disabled);cursor:progress}
footer.lfoot{display:flex;flex-wrap:wrap;justify-content:center;gap:16px;padding:24px 32px;color:var(--color-fg-muted);font-size:12px;line-height:16px;text-align:center}
@media(max-width:767.98px){main.login{align-items:flex-start;padding:64px 24px 24px}form.box{padding:0;border:0;background:none}form.box h1{margin-top:24px}main.login .mirror{top:auto;bottom:10%;height:30%;transform:translateX(-50%)}footer.lfoot{flex-direction:column;align-items:center;gap:4px;padding:16px 24px 28px}}
@media(pointer:coarse){form.box .forgot{margin:-12px 0;padding:12px 0}form.box .pw .reveal{top:4px;right:4px;height:40px}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style></head><body>${body}</body></html>`
// user: nama yang diketik sebelumnya (galat) tetap terisi; fokus pindah ke kata sandi, jadi cukup ketik ulang sandinya
export const loginPage = (err: string, returnTo = '/', user = '', siteName?: string) => {
  const safe = safeReturnTo(returnTo)
  const hidden = safe !== '/' ? `<input type="hidden" name="returnTo" value="${esc(safe)}">` : ''
  const bad = err ? ' aria-invalid="true" aria-describedby="login-err"' : ''
  const campus = siteName ?? currentSiteName()
  // Login L3 "Cermin": tombol teks Tampilkan/Sembunyikan di dalam isian, "Lupa kata sandi?" di samping label (tidak ada alur
  // reset mandiri: membuka petunjuk untuk menghubungi admin jaringan), badge Alpha bila alamat alpha.*, garis logo di belakang.
  const toggle = "var i=document.getElementById('login-pass'),s=i.type==='password';i.type=s?'text':'password';this.setAttribute('aria-pressed',s);this.setAttribute('aria-label',s?'Sembunyikan kata sandi':'Tampilkan kata sandi');this.textContent=s?'Sembunyikan':'Tampilkan'"
  const forgot = "var p=document.getElementById('login-forgot'),o=p.hidden;p.hidden=!o;this.setAttribute('aria-expanded',o)"
  return page('Masuk', `<main class="login">${MIRROR}<form class="box" method="post" action="/login" toolname="login" tooldescription="Sign in to Campus NetMap with username and password." onsubmit="var b=this.querySelector('button[type=submit]');b.disabled=true;b.textContent='Memeriksa…'">${hidden}<div class="brand">${LOGO}<span class="brand-name">Campus NetMap</span><span class="stage" id="stage" hidden>Alpha</span></div><script>if(/^alpha[.-]/.test(location.hostname))document.getElementById('stage').hidden=false</script><h1>Masuk</h1><p class="sub">Pantau jaringan kampus dalam satu peta.</p><div class="fields"><div class="f"><label for="login-user">Nama pengguna</label><input id="login-user" name="user" autocomplete="username"${err ? '' : ' autofocus'} required placeholder="mis. budi" value="${esc(user)}"${bad}></div><div class="f"><div class="pw-head"><label for="login-pass">Kata sandi</label><button type="button" class="forgot" aria-expanded="false" aria-controls="login-forgot" onclick="${forgot}">Lupa kata sandi?</button></div><span class="pw"><input id="login-pass" name="pass" type="password" autocomplete="current-password"${err ? ' autofocus' : ''} required${bad}><button type="button" class="reveal" aria-controls="login-pass" aria-label="Tampilkan kata sandi" aria-pressed="false" onclick="${toggle}">Tampilkan</button></span><p id="login-forgot" class="hint" hidden>Kata sandi dan akun diatur oleh admin jaringan. Hubungi admin untuk mengatur ulang kata sandi.</p>${err ? `<p id="login-err" class="field-err" role="alert">${esc(err)}</p>` : ''}</div><button type="submit">Masuk</button></div></form></main><footer class="lfoot"><span>${esc(campus)}</span><span>Butuh akses? Hubungi admin jaringan</span></footer>`)
}
const html = (res: ServerResponse, code: number, body: string) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' }); res.end(body) }
const fail500 = (res: ServerResponse, e: unknown) => { console.error('netmap: auth', e); if (!res.headersSent) { res.writeHead(500, { 'content-type': 'text/plain' }) } res.end('Kesalahan server') }
const redirect = (res: ServerResponse, to: string, cookie?: string) => { res.writeHead(303, { location: to, ...(cookie ? { 'set-cookie': cookie } : {}) }); res.end() }
const body = (req: IncomingMessage, max = 4000) => new Promise<string>((done) => {
  let b = ''
  req.on('data', (c) => { b += c; if (b.length > max) req.destroy() })
  req.on('end', () => done(b))
  req.on('close', () => done('')) // dibuang di tengah jalan (terlalu besar): tetap selesai, tidak menggantung
})
const form = (req: IncomingMessage) => body(req).then((b) => new URLSearchParams(b))
const jsonBody = (req: IncomingMessage, max = 16_000) => body(req, max).then((b) => {
  let o: unknown
  try { o = JSON.parse(b) } catch { return null }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  return o as Record<string, unknown>
})
// Body JSON objek datar ke URLSearchParams, supaya jalur sandi/akun tetap satu jalur validasi; selain objek = null
const jsonFields = (req: IncomingMessage) => jsonBody(req).then((o) => {
  if (!o) return null
  const f = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (typeof v === 'string' || typeof v === 'number') f.set(k, String(v))
  return f
})
const json = (res: ServerResponse, code: number, data: unknown, cookie?: string) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) }); res.end(JSON.stringify(data)) }

function readSiteConfig(): Record<string, unknown> {
  const raw = meta.get('site_config')
  let parsed: Record<string, unknown> = {}
  if (raw) {
    try {
      const o = JSON.parse(raw)
      if (o && typeof o === 'object' && !Array.isArray(o)) parsed = o as Record<string, unknown>
    } catch { /* abaikan JSON rusak */ }
  }
  const name = (typeof parsed.name === 'string' && parsed.name.trim()) ? parsed.name.trim() : currentSiteName()
  return { ...parsed, name, campusName: name }
}
// Sama dengan slaTarget() di server/sla.ts; tidak diimpor dari sana supaya auth tidak membentuk siklus dengan maintenance.
function operationalSlaTarget(v = process.env.NETMAP_SLA_TARGET) {
  const t = Number(v)
  return v && Number.isFinite(t) && t > 0 && t <= 100 ? t : 99.5
}

function validateSiteConfig(input: Record<string, unknown>, prev: Record<string, unknown>): { ok: true; value: Record<string, unknown> } | { ok: false; message: string } {
  const next: Record<string, unknown> = { ...prev }
  const rawName = input.name !== undefined ? input.name : input.campusName
  if (rawName !== undefined) {
    if (typeof rawName !== 'string' || !rawName.trim() || rawName.trim().length > 120) return { ok: false, message: 'Nama situs wajib 1-120 karakter' }
    next.name = rawName.trim()
  } else if (typeof next.name !== 'string' || !next.name.trim()) {
    next.name = currentSiteName()
  }
  if (input.shortName !== undefined) {
    if (input.shortName === null || input.shortName === '') delete next.shortName
    else if (typeof input.shortName === 'string' && input.shortName.trim().length <= 40) next.shortName = input.shortName.trim()
    else return { ok: false, message: 'shortName maks 40 karakter' }
  }
  if (input.center !== undefined) {
    if (input.center === null) delete next.center
    else if (Array.isArray(input.center) && input.center.length === 2 && input.center.every((x) => typeof x === 'number' && Number.isFinite(x)) && Math.abs(input.center[0]) <= 180 && Math.abs(input.center[1]) <= 90) next.center = [input.center[0], input.center[1]]
    else return { ok: false, message: 'center harus [lng, lat] valid' }
  }
  if (input.zoom !== undefined) {
    if (input.zoom === null) delete next.zoom
    else if (typeof input.zoom === 'number' && Number.isFinite(input.zoom) && input.zoom >= 1 && input.zoom <= 22) next.zoom = input.zoom
    else return { ok: false, message: 'zoom harus angka 1-22' }
  }
  if (input.slaTarget !== undefined) {
    if (input.slaTarget === null) delete next.slaTarget
    else if (typeof input.slaTarget === 'number' && Number.isFinite(input.slaTarget) && input.slaTarget > 0 && input.slaTarget <= 100) next.slaTarget = input.slaTarget
    else return { ok: false, message: 'slaTarget harus angka > 0 dan <= 100' }
  }
  if (input.timezone !== undefined) {
    if (input.timezone === null || input.timezone === '') delete next.timezone
    else if (typeof input.timezone === 'string' && input.timezone.trim().length <= 64) next.timezone = input.timezone.trim()
    else return { ok: false, message: 'timezone maks 64 karakter' }
  }
  if (input.contact !== undefined) {
    if (input.contact === null || input.contact === '') delete next.contact
    else if (typeof input.contact === 'string' && input.contact.trim().length <= 200) next.contact = input.contact.trim()
    else return { ok: false, message: 'contact maks 200 karakter' }
  }
  if (input.logoUrl !== undefined) {
    if (input.logoUrl === null || input.logoUrl === '') delete next.logoUrl
    else if (typeof input.logoUrl === 'string' && input.logoUrl.trim().length <= 200) next.logoUrl = input.logoUrl.trim()
    else return { ok: false, message: 'logoUrl maks 200 karakter' }
  }
  for (const k of ['librenmsUrlTemplate', 'backupUrlTemplate'] as const) {
    const val = input[k]
    if (val === undefined) continue
    if (val === null || val === '') delete next[k]
    else if (typeof val === 'string' && val.trim().length <= 400) next[k] = val.trim()
    else return { ok: false, message: `${k} maks 400 karakter` }
  }
  return { ok: true, value: next }
}

const strOf = (o: Record<string, unknown>, k: string) => (typeof o[k] === 'string' || typeof o[k] === 'number' ? String(o[k]) : '')

function adminAction(o: Record<string, unknown>, me: User): [string, boolean] {
  const id = Number(strOf(o, 'id')), op = strOf(o, 'op')
  const target = users.list().find((u) => u.id === id)
  if (op === 'add') {
    const username = strOf(o, 'username'), name = strOf(o, 'name'), role = strOf(o, 'role'), pass = strOf(o, 'pass')
    const err = validUser(username, name, role, pass)
    if (err) return [err, false]
    if (users.byName(username)) return ['Username sudah dipakai', false]
    const ab = validateAllowedBuildings(o.allowedBuildings)
    if (!ab.ok) return [ab.message, false]
    if (ab.value !== null && !hasAllowedBuildingsCol()) return ['Kolom allowed_buildings belum tersedia', false]
    users.add(username, name, role as Role, pass, ab.value)
    audit(me, 'pengguna.tambah', username, ab.value ? `${role}, gedung: ${ab.value.join(',')}` : role)
    return [`Pengguna ${username} ditambahkan`, true]
  }
  if (!target) return ['Pengguna tidak ada', false]
  // Jangan sampai tidak ada admin aktif yang tersisa
  const lastAdmin = target.role === 'admin' && !target.disabled && users.admins() <= 1
  if (op === 'role') {
    const role = strOf(o, 'role') as Role
    if (!ROLES.includes(role)) return ['Peran tidak dikenal', false]
    if (lastAdmin && role !== 'admin') return ['Harus ada minimal satu admin aktif', false]
    users.setRole(id, role); audit(me, 'pengguna.peran', target.username, `${target.role} ke ${role}`); return [`Peran ${target.username} = ${role}`, true]
  }
  if (op === 'allowedBuildings') {
    const ab = validateAllowedBuildings(o.allowedBuildings)
    if (!ab.ok) return [ab.message, false]
    if (!users.setAllowedBuildings(id, ab.value)) return ['Kolom allowed_buildings belum tersedia', false]
    audit(me, 'pengguna.gedung', target.username, ab.value === null ? 'semua gedung' : ab.value.join(','))
    return [`Akses gedung ${target.username} diperbarui`, true]
  }
  if (op === 'pass') {
    const pass = strOf(o, 'pass')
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

function patchUser(id: number, o: Record<string, unknown>, me: User): [number, { ok: boolean; message?: string; user?: User & { disabled: number; created: number } }] {
  const target = users.list().find((u) => u.id === id)
  if (!target) return [404, { ok: false, message: 'Pengguna tidak ada' }]
  const lastAdmin = target.role === 'admin' && !target.disabled && users.admins() <= 1
  if (o.name !== undefined) {
    if (typeof o.name !== 'string' || !o.name.trim() || o.name.length > 60) return [400, { ok: false, message: 'Nama wajib, maks 60 karakter' }]
  }
  if (o.role !== undefined) {
    if (typeof o.role !== 'string' || !ROLES.includes(o.role as Role)) return [400, { ok: false, message: 'Peran tidak dikenal' }]
    if (lastAdmin && o.role !== 'admin') return [400, { ok: false, message: 'Harus ada minimal satu admin aktif' }]
  }
  if (o.pass !== undefined) {
    if (typeof o.pass !== 'string' || o.pass.length < 8) return [400, { ok: false, message: 'Kata sandi minimal 8 karakter' }]
  }
  if (o.disabled !== undefined) {
    if (typeof o.disabled !== 'boolean') return [400, { ok: false, message: 'disabled harus boolean' }]
    if (o.disabled && (id === me.id || lastAdmin)) return [400, { ok: false, message: 'Tidak bisa menonaktifkan akun ini' }]
  }
  let nextAb: string[] | null | undefined
  if (o.allowedBuildings !== undefined) {
    const ab = validateAllowedBuildings(o.allowedBuildings)
    if (!ab.ok) return [400, { ok: false, message: ab.message }]
    if (!hasAllowedBuildingsCol()) return [400, { ok: false, message: 'Kolom allowed_buildings belum tersedia' }]
    nextAb = ab.value
  }
  const changed: string[] = []
  if (o.name !== undefined) { users.setName(id, o.name as string); changed.push('name') }
  if (o.role !== undefined) { users.setRole(id, o.role as Role); changed.push(`role=${o.role}`) }
  if (nextAb !== undefined) { users.setAllowedBuildings(id, nextAb); changed.push(`allowedBuildings=${nextAb === null ? 'all' : nextAb.join(',')}`) }
  if (o.pass !== undefined) { users.setPass(id, o.pass as string); changed.push('pass') }
  if (o.disabled !== undefined) { users.setDisabled(id, o.disabled as boolean); changed.push(o.disabled ? 'disabled' : 'enabled') }
  if (changed.length) audit(me, 'pengguna.ubah', target.username, changed.join(', '))
  const updated = users.list().find((u) => u.id === id)
  return [200, { ok: true, user: updated }]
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
          if (blocked(`ip:${ip}`) || blocked(`u:${name.toLowerCase()}`)) return html(res, 429, loginPage('Terlalu banyak percobaan. Coba lagi 15 menit lagi.', returnTo, name))
          const u = users.byName(name)
          fail(`ip:${ip}`); fail(`u:${name.toLowerCase()}`) // dihitung sebelum await: tebakan paralel tak lolos cek blocked bersamaan
          const good = (await checkPass(f.get('pass') ?? '', u?.hash ?? DUMMY)) && !!u && !u.disabled
          // Hanya username (yang berbentuk username sah, supaya sandi yang salah ketik di kolom user tidak tersimpan), tidak pernah sandi
          if (!good) { audit(USERNAME.test(name) ? name : '(tidak valid)', 'login.gagal', null, ip); return html(res, 401, loginPage('Nama pengguna atau kata sandi salah', returnTo, name)) }
          const f2 = fails.get(`ip:${ip}`); if (f2 && --f2.n <= 0) fails.delete(`ip:${ip}`) // berhasil: hitungan IP dikembalikan
          const sid = randomBytes(24).toString('hex'), now = Date.now()
          db.prepare('INSERT INTO sessions (sid, user_id, created, expires) VALUES (?, ?, ?, ?)').run(sha(sid), u.id, now, now + SESSION_MS)
          fails.delete(`u:${name.toLowerCase()}`)
          audit(u, 'login', null, ip)
          const secure = cookieSecure(req) ? '; Secure' : ''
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
        if (path === '/api/site') {
          if (req.method === 'GET') {
            const cfg = readSiteConfig()
            const sla = typeof cfg.slaTarget === 'number' ? cfg.slaTarget : operationalSlaTarget()
            return json(res, 200, { ...cfg, slaTarget: sla })
          }
          if (req.method !== 'PUT') return json(res, 405, { ok: false, message: 'Metode tidak didukung' })
          if (!can(user, 'admin')) return json(res, 403, { ok: false, message: 'Hanya admin' })
          return void jsonBody(req).then((o) => {
            if (!o) return json(res, 400, { ok: false, message: 'Body JSON tidak valid' })
            const v = validateSiteConfig(o, readSiteConfig())
            if (!v.ok) return json(res, 400, { ok: false, message: v.message })
            const name = String(v.value.name)
            meta.set('site_config', JSON.stringify(v.value))
            meta.set('site_name', name)
            audit(user, 'situs.ubah', name)
            json(res, 200, { ok: true, ...v.value })
          }).catch((e) => fail500(res, e))
        }
        // Kelola pengguna & akun sendiri kini di SPA (Akses -> Pengguna, Akun saya); tautan lama diarahkan ke sana
        if (path === '/admin' || path === '/account') { res.writeHead(302, { location: path === '/admin' ? '/akses?tab=pengguna' : '/akun' }); return void res.end() }
        if (path === '/api/users') {
          if (!can(user, 'admin')) return json(res, 403, { ok: false, message: 'Hanya admin' })
          if (req.method === 'GET') return json(res, 200, users.list())
          if (req.method !== 'POST') return json(res, 405, { ok: false, message: 'Metode tidak didukung' })
          return void jsonBody(req).then((o) => {
            if (!o) return json(res, 400, { ok: false, message: 'Body JSON tidak valid' })
            idempotent(req, res, 'users', () => { const [message, ok] = adminAction(o, user); return [ok ? 200 : 400, { ok, message }] })
          }).catch((e) => fail500(res, e))
        }
        const userPatch = /^\/api\/users\/(\d+)$/.exec(path)
        if (userPatch) {
          if (!can(user, 'admin')) return json(res, 403, { ok: false, message: 'Hanya admin' })
          if (req.method !== 'PATCH') return json(res, 405, { ok: false, message: 'Metode tidak didukung' })
          return void jsonBody(req).then((o) => {
            if (!o) return json(res, 400, { ok: false, message: 'Body JSON tidak valid' })
            const [code, payload] = patchUser(Number(userPatch[1]), o, user)
            json(res, code, payload)
          }).catch((e) => fail500(res, e))
        }
        if (path === '/api/account/password') {
          if (req.method !== 'POST') return json(res, 405, { ok: false, message: 'Metode tidak didukung' })
          return void jsonFields(req).then(async (f) => {
            if (!f) return json(res, 400, { ok: false, message: 'Body JSON tidak valid' })
            const full = users.byName(user.username)!, pk = `pw:${user.id}` // sesi curian tidak boleh menebak sandi lama tanpa batas
            if (blocked(pk)) return json(res, 429, { ok: false, message: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' })
            fail(pk) // dihitung sebelum await, sama seperti login
            if (!(await checkPass(f.get('old') ?? '', full.hash))) return json(res, 400, { ok: false, message: 'Kata sandi sekarang salah' })
            fails.delete(pk)
            const pass = f.get('pass') ?? ''
            if (pass.length < 8) return json(res, 400, { ok: false, message: 'Kata sandi minimal 8 karakter' })
            users.setPass(user.id, pass)
            audit(user, 'sandi.ganti')
            json(res, 200, { ok: true, message: 'Kata sandi diganti. Silakan masuk lagi.' }, `${COOKIE}=; Path=/; Max-Age=0`)
          }).catch((e) => fail500(res, e))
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
