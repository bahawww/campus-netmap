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
const page = (title: string, body: string) => {
  // sinkron dengan tokens.css
  const darkVars = '--bg:#0A0A0C;--surface:#161617;--surface2:#1D1D1F;--card:#161617;--fg:#F5F5F7;--muted:#A1A1A6;--ph:#8E8E93;--line:#2C2C2E;--line2:#6E6E73;--acc:#0071E3;--acc2:#2997FF;--ok:#34D399;--warn:#F0913A;--err:#F87171;--field:#1D1D1F;--hover:#1D1D1F;--chip:#1D1D1F;--chipadm:#0D2340;--chipon:#0E2A24;--chipwarn:#2A1C10;--chipoff:#2E1520;--avbg:#0D2340;--pop:#161617;--ring:rgb(41 151 255/.28);--cta:#0071E3;--ctah:#006EDB;--oncta:#FFFFFF;--hero:#0A0A0C;--mapground:#111113;--elev:0 8px 24px -8px rgb(10 10 12/.6);color-scheme:dark'
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="theme-color" content="#0071E3"><title>${esc(title)} · NetTwin Kampus</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<script>try{var t=localStorage.getItem('netmap-theme');if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark');else if(t==='light')document.documentElement.classList.add('light')}catch(e){}</script>
<style>/* sinkron dengan tokens.css */
@font-face{font-family:'Plus Jakarta Sans';src:url(/fonts/plus-jakarta-sans.woff2) format('woff2');font-weight:200 800;font-display:swap}
:root{--bg:#FFFFFF;--surface:#F5F5F7;--surface2:#E8E8ED;--card:#FFFFFF;--fg:#1D1D1F;--muted:#5E5E63;--ph:#636368;--line:#D2D2D7;--line2:#86868B;--acc:#0071E3;--acc2:#0066CC;--ok:#0B7550;--warn:#8A5300;--err:#B8283A;--field:#F5F5F7;--hover:#E8E8ED;--chip:#F5F5F7;--chipadm:#E8F1FC;--chipon:#E2F2EB;--chipwarn:#FBEEDA;--chipoff:#FBE6E9;--avbg:#E8F1FC;--pop:#FFFFFF;--ring:rgb(0 113 227/.22);--cta:#0071E3;--ctah:#006EDB;--oncta:#FFFFFF;--hero:#F5F5F7;--mapground:#F2F2F5;--elev:0 1px 2px rgb(29 29 31/.04),0 8px 24px -8px rgb(29 29 31/.12);color-scheme:light}
.dark{${darkVars}}
@media(prefers-color-scheme:dark){:root:not(.light){${darkVars}}}
*{box-sizing:border-box}html,body{overflow-x:clip}body{font:500 14px/1.5 'Plus Jakarta Sans Variable','Plus Jakarta Sans',system-ui,sans-serif;margin:0;background:var(--hero);color:var(--fg);-webkit-font-smoothing:antialiased}
main{max-width:960px;margin:0 auto;padding:36px 20px 48px}main.srv-narrow{max-width:680px}
h1{font-size:24px;font-weight:700;line-height:1.25;letter-spacing:-.02em;margin:0}h2{font-size:15px;font-weight:600;line-height:1.35;letter-spacing:-.01em;margin:0 0 14px}
a{color:var(--acc2);text-decoration-color:var(--line2);text-underline-offset:3px}a.back{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;text-decoration:none;color:var(--acc2)}a.back:hover{text-decoration:underline}
.nav-top{margin-bottom:16px}.muted{color:var(--muted);font-size:13px}.w{font-weight:600}.note{margin:14px 0 0}
input,select,button{font:inherit;font-size:14px;min-height:40px;padding:8px 12px;border:1px solid var(--line2);border-radius:10px;background:var(--field);color:var(--fg)}
input::placeholder{color:var(--ph)}input:focus,select:focus{outline:none;border-color:var(--acc);box-shadow:0 0 0 3px var(--ring)}
button:focus-visible,a:focus-visible,summary:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
button{cursor:pointer;font-weight:600;border-radius:980px;padding:8px 18px;background:var(--card);color:var(--fg);transition:background-color .15s,border-color .15s,transform .15s}
button:hover:not(:disabled){background:var(--hover)}button:active:not(:disabled){transform:scale(.98)}button:disabled{opacity:.5;cursor:default}
form.box button,form.row>button:last-child,.add button{background:var(--cta);border-color:transparent;color:var(--oncta);box-shadow:none}
form.box button:hover:not(:disabled),form.row>button:last-child:hover:not(:disabled),.add button:hover:not(:disabled){background:var(--ctah);border-color:transparent}
button.danger{color:var(--err);border-color:var(--err);background:var(--card)}button.danger:hover:not(:disabled){background:var(--chipoff)}
main.login-split{display:grid;grid-template-columns:minmax(360px,1fr) minmax(360px,1.1fr);max-width:none;min-height:100dvh;margin:0;padding:0;background:var(--bg)}
.login-pane{display:grid;place-items:center;padding:40px 32px;background:var(--bg)}
.login-art{display:grid;place-items:center;padding:48px 40px;background:var(--surface);border-left:1px solid var(--line);overflow:hidden}
.art-wrap{width:min(520px,100%);display:flex;flex-direction:column;align-items:center;gap:20px}
.campus-svg{width:100%;height:auto;display:block}
.campus-svg .site{fill:var(--mapground);stroke:var(--line);stroke-width:1}
.campus-svg .axis{fill:none;stroke:var(--line);stroke-width:1;stroke-dasharray:4 6}
.campus-svg .plaza{fill:none;stroke:var(--line);stroke-width:1}
.campus-svg .bldg{fill:var(--card);stroke:var(--line2);stroke-opacity:.55;stroke-width:1.2}
.campus-svg .room{fill:none;stroke:var(--line);stroke-width:.9}
.campus-svg .link{fill:none;stroke:var(--acc2);stroke-opacity:.38;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.campus-svg .hub{fill:var(--card);stroke:var(--acc2);stroke-width:1.6}
.campus-svg .node-idle{fill:var(--line2)}
.campus-svg .lbl{fill:var(--muted);font-size:10px;font-weight:600;letter-spacing:.01em}
@keyframes status-pulse{0%{transform:scale(.55);opacity:.5}70%{transform:scale(1.5);opacity:0}100%{transform:scale(1.5);opacity:0}}
.pulse-ring{fill:none;stroke-width:2;transform-box:fill-box;transform-origin:center;animation:status-pulse 2.6s cubic-bezier(.22,1,.36,1) infinite}
.pulse-ok{stroke:var(--ok);animation-delay:0s}.pulse-warn{stroke:var(--warn);animation-delay:.85s}.pulse-err{stroke:var(--err);animation-delay:1.7s}
.pulse-dot{stroke:var(--card);stroke-width:2.5}.dot-ok{fill:var(--ok)}.dot-warn{fill:var(--warn)}.dot-err{fill:var(--err)}
.art-legend{display:flex;flex-wrap:wrap;justify-content:center;gap:18px;font-size:12px;font-weight:500;color:var(--muted)}
.art-legend span{display:inline-flex;align-items:center;gap:7px}.leg-dot{width:8px;height:8px;border-radius:50%;display:inline-block}
.leg-ok{background:var(--ok)}.leg-warn{background:var(--warn)}.leg-err{background:var(--err)}
form.box{width:min(392px,100%);margin:0;padding:36px 32px;background:var(--card);border-radius:18px;border:1px solid var(--line);box-shadow:var(--elev)}
form.box .brand-logo{width:44px;height:44px;display:block}
form.box h1{margin:18px 0 6px}form.box>p.muted{margin:0 0 22px;font-size:14px}
form.box label{display:block;font-size:12px;font-weight:600;color:var(--muted);margin-top:14px}
form.box input{width:100%;min-height:44px;padding:10px 14px;margin-top:6px}
form.box button{width:100%;min-height:44px;margin-top:24px;padding:10px 20px}
.err{color:var(--err);font-weight:600}.ok{color:var(--ok);font-weight:600}
.banner{margin:0 0 16px;padding:10px 14px;border-radius:12px;font-size:13px;line-height:1.45}
.banner.err{background:var(--chipoff);color:var(--err)}.banner.ok{background:var(--chipon);color:var(--ok)}
.card{background:var(--card);border-radius:18px;border:1px solid var(--line);box-shadow:var(--elev);padding:24px;margin-bottom:18px}
.card.flush{padding:0}.card.flush table{border:0;border-radius:18px;box-shadow:none}
.profile-head{padding-bottom:18px;margin-bottom:18px;border-bottom:1px solid var(--line)}
.profile-name{margin:0 0 2px;font-size:16px;font-weight:600;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.profile-head .muted{margin:0}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.row>input{flex:1 1 180px;min-width:0}
.add{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;align-items:end}
.add label{display:block;font-size:12px;font-weight:600;color:var(--muted)}.add input,.add select{width:100%;margin-top:6px}
table{width:100%;border-collapse:collapse;background:var(--card)}
thead th{font-size:12px;font-weight:600;color:var(--muted);background:var(--surface2)}
thead tr:first-child th:first-child{border-top-left-radius:18px}thead tr:first-child th:last-child{border-top-right-radius:18px}
tbody tr:last-child td:first-child{border-bottom-left-radius:18px}tbody tr:last-child td:last-child{border-bottom-right-radius:18px}
td,th{padding:12px 16px;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}
tbody tr:last-child td{border-bottom:0}tbody tr:hover{background:var(--hover)}
th.act-col,td.act-col{text-align:right}
.role-form{display:inline-flex;gap:8px;align-items:center;margin:0}
.who{display:flex;align-items:center;gap:12px}
.av{display:grid;place-items:center;flex:none;width:34px;height:34px;border-radius:50%;background:var(--avbg);color:var(--acc2);font-weight:700;font-size:13px;text-transform:uppercase}
.av.av-lg{width:42px;height:42px;font-size:16px}
.chip{display:inline-flex;align-items:center;padding:3px 10px;border-radius:980px;font-size:12px;font-weight:600;background:var(--chip);color:var(--muted)}
.chip.admin{background:var(--chipadm);color:var(--acc2)}.chip.on{background:var(--chipon);color:var(--ok)}.chip.off{background:var(--chipoff);color:var(--err)}
details.more{position:relative;display:inline-block}
details.more summary{cursor:pointer;list-style:none;display:inline-flex;align-items:center;min-height:36px;padding:6px 14px;border:1px solid var(--line2);border-radius:980px;font-weight:600;font-size:13px;background:var(--card);color:var(--fg);transition:background-color .15s}
details.more summary::-webkit-details-marker{display:none}details.more summary:hover,details.more[open] summary{background:var(--hover)}
details.more .pop{position:absolute;right:0;z-index:5;margin-top:8px;width:276px;padding:14px;background:var(--pop);border-radius:14px;border:1px solid var(--line);box-shadow:var(--elev);display:flex;flex-direction:column;gap:10px;text-align:left}
details.more .pop form{display:flex;gap:8px;margin:0}details.more .pop input{flex:1;min-width:0}
@media(max-width:719.98px){main{padding:24px 16px 40px}main.login-split{grid-template-columns:1fr;background:var(--hero)}.login-pane{padding:24px 16px;background:var(--hero)}.login-art{display:none}form.box{max-width:400px;padding:28px 22px}.card{padding:20px 16px}.card.flush{overflow-x:auto}table{min-width:560px}details.more .pop{right:0}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}.pulse-ring{opacity:.28;transform:none}}</style></head><body>${body}</body></html>`
}
export const loginPage = (err: string, returnTo = '/') => {
  const safe = safeReturnTo(returnTo)
  const hidden = safe !== '/' ? `<input type="hidden" name="returnTo" value="${esc(safe)}">` : ''
  const illustration = `<svg class="campus-svg" viewBox="0 0 520 440" xmlns="http://www.w3.org/2000/svg" focusable="false">
<rect class="site" x="20" y="20" width="480" height="400" rx="18"/>
<path class="axis" d="M20 220H500M248 20V420"/>
<circle class="plaza" cx="248" cy="220" r="34"/>
<g><rect class="bldg" x="52" y="52" width="148" height="108" rx="10"/><path class="room" d="M116 52V160M52 106H116"/><text class="lbl" x="64" y="74">Rektorat</text></g>
<g><rect class="bldg" x="296" y="52" width="172" height="96" rx="10"/><path class="room" d="M352 52V148M410 52V148M296 102H468"/><text class="lbl" x="308" y="74">Lab Jaringan</text></g>
<g><rect class="bldg" x="324" y="178" width="144" height="84" rx="10"/><path class="room" d="M376 178V262M324 220H376"/><text class="lbl" x="336" y="200">Perpustakaan</text></g>
<g><rect class="bldg" x="52" y="188" width="132" height="76" rx="10"/><path class="room" d="M100 188V264M142 188V264"/><text class="lbl" x="64" y="210">Gedung A</text></g>
<g><rect class="bldg" x="52" y="294" width="160" height="92" rx="10"/><path class="room" d="M106 294V386M158 294V386M52 340H212"/><text class="lbl" x="64" y="316">Pusat Data</text></g>
<g><rect class="bldg" x="296" y="290" width="172" height="96" rx="10"/><path class="room" d="M366 290V386M296 338H366"/><rect class="room" x="382" y="306" width="70" height="64" rx="6"/><text class="lbl" x="308" y="312">Gedung B</text></g>
<path class="link" d="M248 220V114H154M248 220V102H382M248 220H398M248 220H184V232H122M248 220V340H134M248 220V338H382"/>
<circle class="hub" cx="248" cy="220" r="4.5"/>
<circle class="node-idle" cx="122" cy="232" r="3"/><circle class="node-idle" cx="134" cy="340" r="3"/><circle class="node-idle" cx="382" cy="338" r="3"/>
<circle class="pulse-ring pulse-ok" cx="154" cy="114" r="14"/><circle class="pulse-dot dot-ok" cx="154" cy="114" r="5.5"/>
<circle class="pulse-ring pulse-warn" cx="382" cy="102" r="14"/><circle class="pulse-dot dot-warn" cx="382" cy="102" r="5.5"/>
<circle class="pulse-ring pulse-err" cx="398" cy="220" r="14"/><circle class="pulse-dot dot-err" cx="398" cy="220" r="5.5"/>
</svg>`
  return page('Masuk', `<main class="login-split"><section class="login-pane"><form class="box" method="post" action="/login" toolname="login" tooldescription="Sign in to NetTwin Kampus with username and password.">${hidden}<img class="brand-logo" src="/favicon.svg" alt="" width="44" height="44"><h1>NetTwin Kampus</h1><p class="muted">Masuk untuk membuka pemantauan jaringan kampus.</p>${err ? `<p class="banner err" role="alert">${esc(err)}</p>` : ''}<label>User<input name="user" autocomplete="username" autofocus required></label><label>Password<input name="pass" type="password" autocomplete="current-password" required></label><button>Masuk</button></form></section><aside class="login-art" aria-hidden="true"><div class="art-wrap">${illustration}<div class="art-legend"><span><i class="leg-dot leg-ok"></i>Normal</span><span><i class="leg-dot leg-warn"></i>Peringatan</span><span><i class="leg-dot leg-err"></i>Gangguan</span></div></div></aside></main>`)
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
export function accountPage(u: User, msg = '', ok = false) {
  return page('Akun', `<main class="srv-narrow"><div class="nav-top"><a class="back" href="/">← Peta</a></div>
<div class="top"><h1>Akun</h1></div>
<section class="card"><div class="who profile-head"><span class="av av-lg" aria-hidden="true">${esc(u.username.slice(0, 1))}</span><div><p class="profile-name">${esc(u.name)} <span class="chip${u.role === 'admin' ? ' admin' : ''}">${esc(u.role)}</span></p><p class="muted"><span class="w">${esc(u.username)}</span></p></div></div>
${msg ? `<p class="banner ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(msg)}</p>` : ''}<h2>Ganti kata sandi</h2>
<form method="post" action="/account" class="row" toolname="change_password" tooldescription="Change the current user's password."><input name="old" type="password" aria-label="Kata sandi sekarang" placeholder="Kata sandi sekarang" autocomplete="current-password" required><input name="pass" type="password" aria-label="Kata sandi baru (minimal 8 karakter)" placeholder="Kata sandi baru (min. 8)" autocomplete="new-password" required><button>Ganti kata sandi</button></form>
<p class="muted note">Setelah diganti, semua sesi akun ini keluar.</p></section></main>`)
}

// Halaman admin: daftar pengguna, tambah, ubah peran, reset sandi, nonaktifkan, hapus
export function adminPage(me: User, msg = '', ok = false) {
  const opts = (r: string) => ROLES.map((x) => `<option${x === r ? ' selected' : ''}>${x}</option>`).join('')
  const list = users.list()
  const rows = list.map((u) => {
    const self = u.id === me.id
    const hid = (op: string) => `<input type="hidden" name="op" value="${op}"><input type="hidden" name="id" value="${u.id}">`
    return `<tr><td><div class="who"><span class="av" aria-hidden="true">${esc(u.username.slice(0, 1))}</span><div><span class="w">${esc(u.username)}</span>${self ? ' <span class="chip">Anda</span>' : ''}<br><span class="muted">${esc(u.name)}</span></div></div></td>
<td><form method="post" action="/admin" class="role-form" toolname="admin_set_user_role" tooldescription="Change a user's role (viewer, editor, admin).">${hid('role')}<select name="role" aria-label="Peran ${esc(u.username)}">${opts(u.role)}</select><button>Simpan</button></form></td>
<td><span class="chip ${u.disabled ? 'off' : 'on'}">${u.disabled ? 'Nonaktif' : 'Aktif'}</span></td>
<td class="act-col"><details class="more"><summary>Kelola</summary><div class="pop">
<form method="post" action="/admin" toolname="admin_reset_user_password" tooldescription="Reset a user's password.">${hid('pass')}<input name="pass" type="password" placeholder="Sandi baru (min. 8)" autocomplete="new-password" aria-label="Sandi baru ${esc(u.username)}" required><button>Reset</button></form>
<form method="post" action="/admin" toolname="admin_toggle_user_status" tooldescription="Enable or disable a user account.">${hid(u.disabled ? 'enable' : 'disable')}<button${self ? ' disabled' : ''} style="flex:1">${u.disabled ? 'Aktifkan akun' : 'Nonaktifkan akun'}</button></form>
<form method="post" action="/admin" toolname="admin_delete_user" tooldescription="Permanently delete a user account." onsubmit="return confirm('Hapus pengguna ${esc(u.username)}? Tidak bisa dibatalkan.')">${hid('delete')}<button class="danger"${self ? ' disabled' : ''} style="flex:1">Hapus pengguna</button></form>
</div></details></td></tr>`
  }).join('')
  return page('Pengguna', `<main><div class="nav-top"><a class="back" href="/">← Kembali ke peta</a></div>
<div class="top"><h1>Pengguna</h1><span class="chip">${list.length} akun</span></div>
${msg ? `<p class="banner ${ok ? 'ok' : 'err'}" role="status">${esc(msg)}</p>` : ''}
<form method="post" action="/admin" class="card" toolname="admin_add_user" tooldescription="Create a new user account with username, display name, role, and password."><h2>Tambah pengguna</h2><input type="hidden" name="op" value="add"><div class="add">
<label>Username<input name="username" autocomplete="off" required></label><label>Nama tampil<input name="name" required></label><label>Peran<select name="role">${opts('editor')}</select></label><label>Sandi (min. 8)<input name="pass" type="password" autocomplete="new-password" required></label><button>Tambah</button></div>
<p class="muted note">viewer: lihat dan laporan. editor: ubah peta, simpan versi. admin: ditambah kelola pengguna dan kembalikan versi.</p></form>
<div class="card flush"><table><thead><tr><th scope="col">Pengguna</th><th scope="col">Peran</th><th scope="col">Status</th><th scope="col" class="act-col">Aksi</th></tr></thead><tbody>${rows}</tbody></table></div></main>`)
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
