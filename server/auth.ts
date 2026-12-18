import { createHash, randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto'
import { isIPv4 } from 'node:net'
import { promisify } from 'node:util'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerHost, ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { db } from './db.ts'
import { idempotent } from './idem.ts'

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
export const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const sidOf = (req: IncomingMessage) => /(?:^|;\s*)netmap_sid=([0-9a-f]{48})/.exec(req.headers.cookie ?? '')?.[1]
export function userOf(req: IncomingMessage): User | null {
  const sid = sidOf(req)
  if (!sid) return null
  return (db.prepare('SELECT u.id, u.username, u.name, u.role FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.sid = ? AND s.expires > ? AND u.disabled = 0').get(sha(sid), Date.now()) as User | undefined) ?? null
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
// yang masih menyimpan logo kubus lama. Bentuknya sama dengan LogoMark di src/shell/Shell.tsx; warnanya ikut aksen.
const LOGO = '<svg class="brand-logo" viewBox="0 0 64 64" width="40" height="40" aria-hidden="true" focusable="false"><path d="M29.6 5.4L29.6 58.6L7.75 46L7.75 18Z"/><path fill-rule="evenodd" d="M34.4 5.4L56.25 18L56.25 46L34.4 58.6ZM39.86 45.3L50.79 39L50.79 25L39.86 18.7Z"/></svg>'
// Naikkan angka ini setiap kali ikon di public/ diganti, agar browser mengambil berkas baru.
export const ICON_V = '2'
// Opsi F: deretan gedung kampus isometrik di dasar halaman login, dengan AP di atap dan tautan nirkabel putus-putus.
// Sudut 30° sama dengan sisi miring segi enam logo. Murni hiasan (aria-hidden), tanpa data kampus; warnanya ikut aksen lewat CSS (currentColor).
const SKYLINE = (() => {
  const C = Math.cos(Math.PI / 6), f = (n: number) => +n.toFixed(1)
  const pt = (x: number, y: number) => `${f(x)} ${f(y)}`
  const poly = (cls: string, ps: [number, number][]) => `<path class="${cls}" d="M${ps.map(([x, y]) => pt(x, y)).join('L')}Z"/>`
  // [x sudut depan, y sudut depan (tanah), lebar (kiri), dalam (kanan), tinggi, jumlah lantai]
  const blds: [number, number, number, number, number, number][] = [
    [96, 194, 60, 46, 64, 3], [236, 197, 86, 58, 92, 4], [372, 189, 50, 40, 56, 2], [524, 197, 108, 66, 84, 4],
    [684, 195, 58, 56, 112, 6], [826, 190, 88, 50, 76, 3], [964, 197, 70, 58, 104, 5], [1104, 193, 58, 44, 70, 3],
  ]
  const out: string[] = [], aps: [number, number][] = []
  for (const [fx, fy, w, d, h, n] of [...blds].sort((a, b) => a[1] - b[1])) {
    const L: [number, number] = [fx - w * C, fy - w / 2], R: [number, number] = [fx + d * C, fy - d / 2]
    const up = ([x, y]: [number, number], z = h): [number, number] => [x, y - z]
    const B: [number, number] = [L[0] + R[0] - fx, L[1] + R[1] - fy], F: [number, number] = [fx, fy]
    out.push(poly('l', [L, F, up(F), up(L)]), poly('r', [F, R, up(R), up(F)]), poly('t', [up(L), up(F), up(R), up(B)]))
    // Jendela: satu pita per lantai di kedua sisi
    const rowH = h / n
    for (let i = 0; i < n; i++) {
      const z1 = rowH * i + rowH * 0.32, z2 = rowH * i + rowH * 0.68
      for (const [a, b, cols] of [[L, F, Math.max(2, Math.round(w / 22))], [F, R, Math.max(2, Math.round(d / 22))]] as const) {
        for (let k = 0; k < cols; k++) {
          const t1 = (k + 0.25) / cols, t2 = (k + 0.75) / cols
          const at = (t: number, z: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - z]
          out.push(poly('w', [at(t1, z1), at(t2, z1), at(t2, z2), at(t1, z2)]))
        }
      }
    }
    // Titik akses di tengah atap
    const top = up(F), back = up(B), cx = (top[0] + back[0]) / 2, cy = (top[1] + back[1]) / 2
    out.push(`<path class="m" d="M${pt(cx, cy)}V${f(cy - 12)}"/><circle class="halo" cx="${f(cx)}" cy="${f(cy - 14)}" r="7"/><circle class="ap" cx="${f(cx)}" cy="${f(cy - 14)}" r="3"/>`)
    aps.push([cx, cy - 14])
  }
  aps.sort((a, b) => a[0] - b[0])
  for (let i = 1; i < aps.length; i++) {
    const [x1, y1] = aps[i - 1], [x2, y2] = aps[i]
    out.push(`<path class="link" d="M${pt(x1, y1)}Q${pt((x1 + x2) / 2, Math.min(y1, y2) - 22)} ${pt(x2, y2)}"/>`)
  }
  return `<svg class="skyline" viewBox="0 0 1200 200" aria-hidden="true" focusable="false">${out.join('')}</svg>`
})()
const page = (title: string, body: string) => {
  // sinkron dengan tokens.css
  const darkVars = '--bg:#000000;--surface:#1C1C1E;--surface2:#2C2C2E;--card:#1C1C1E;--fg:#F5F5F7;--muted:#A1A1A6;--ph:#8E8E93;--line:#38383A;--line2:#8E8E93;--acc:#7C93FF;--acc2:#7C93FF;--ok:#30D158;--warn:#FF9F0A;--err:#FF453A;--field:#1C1C1E;--hover:#2C2C2E;--chip:#2C2C2E;--chipadm:#0A2540;--chipon:#0F2A17;--chipwarn:#33240F;--chipoff:#3A1A18;--avbg:#0A2540;--pop:#2C2C2E;--ring:rgb(124 147 255/.28);--cta:#7C93FF;--ctah:#95A8FF;--oncta:#0A0A0A;--hero:#000000;--mapground:#1A1A1C;--elev:0 0 0 1px rgb(255 255 255/.06);color-scheme:dark'
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="color-scheme" content="light dark"><meta name="theme-color" content="#F5F5F7"><title>${esc(title)} · Campus NetMap</title><link rel="icon" type="image/svg+xml" href="/favicon.svg?v=${ICON_V}"><link rel="icon" href="/favicon.ico?v=${ICON_V}" sizes="48x48"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=${ICON_V}">
<script>try{localStorage.removeItem('fw.me.role')}catch(e){}try{var t=localStorage.getItem('netmap-theme');if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark');else if(t==='light')document.documentElement.classList.add('light')}catch(e){}</script>
<style>/* sinkron dengan tokens.css */
@font-face{font-family:'Inter Variable';src:url(/fonts/inter.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{--bg:#FFFFFF;--surface:#F5F5F7;--surface2:#E8E8ED;--card:#FFFFFF;--fg:#1D1D1F;--muted:#67676C;--ph:#6E6E73;--line:#D2D2D7;--line2:#86868B;--acc:#2B4FD6;--acc2:#2B4FD6;--ok:#1F7A35;--warn:#B25000;--err:#D70015;--field:#FFFFFF;--hover:#F5F5F7;--chip:#F5F5F7;--chipadm:#E8F1FB;--chipon:#E3F1E6;--chipwarn:#F6E9DF;--chipoff:#FAE0E2;--avbg:#E8F1FB;--pop:#FFFFFF;--ring:rgb(43 79 214/.18);--cta:#2B4FD6;--ctah:#2442B8;--oncta:#FFFFFF;--hero:#F5F5F7;--mapground:#F2F2F4;--elev:0 1px 2px rgb(0 0 0/.04),0 12px 40px rgb(0 0 0/.08);color-scheme:light}
.dark{${darkVars}}
@media(prefers-color-scheme:dark){:root:not(.light){${darkVars}}}
*{box-sizing:border-box}html,body{overflow-x:clip}body{font:400 14px/1.45 -apple-system,BlinkMacSystemFont,'SF Pro Text','Inter Variable','Segoe UI Variable',Roboto,system-ui,sans-serif;margin:0;background:var(--hero);color:var(--fg);-webkit-font-smoothing:antialiased}
main{max-width:960px;margin:0 auto;padding:36px 20px 48px}main.srv-narrow{max-width:680px}
h1{font-size:24px;font-weight:600;line-height:1.25;letter-spacing:-.02em;margin:0}h2{font-size:15px;font-weight:600;line-height:1.35;letter-spacing:-.01em;margin:0 0 14px}
a{color:var(--acc2);text-decoration-color:var(--line2);text-underline-offset:3px}a.back{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;text-decoration:none;color:var(--acc2)}a.back:hover{text-decoration:underline}
.nav-top{margin-bottom:16px}.muted{color:var(--muted);font-size:13px}.w{font-weight:600}.note{margin:14px 0 0}
input,select,button{font:inherit;font-size:14px;min-height:40px;padding:8px 12px;border:1px solid var(--line2);border-radius:980px;background:var(--field);color:var(--fg)}
input::placeholder{color:var(--ph)}input:focus,select:focus{outline:none;border-color:var(--acc);box-shadow:0 0 0 3px var(--ring)}
button:focus-visible,a:focus-visible,summary:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
button{cursor:pointer;font-weight:600;border-radius:980px;padding:8px 18px;background:var(--card);color:var(--fg);transition:background-color .15s,border-color .15s,transform .15s}
button:hover:not(:disabled){background:var(--hover)}button:active:not(:disabled){transform:scale(.98)}button:disabled{opacity:.5;cursor:default}
form.box button[type=submit],form.row>button:last-child,.add button{background:var(--cta);border-color:transparent;color:var(--oncta);box-shadow:none}
form.box button[type=submit]:hover:not(:disabled),form.row>button:last-child:hover:not(:disabled),.add button:hover:not(:disabled){background:var(--ctah);border-color:transparent}
button.danger{color:var(--err);border-color:var(--err);background:var(--card)}button.danger:hover:not(:disabled){background:var(--chipoff)}
main.login{position:relative;isolation:isolate;display:grid;place-items:center;max-width:none;min-height:100dvh;margin:0;padding:40px 20px;background:var(--hero)}
main.login{--sky:clamp(720px,100vw,1440px);padding-bottom:calc(var(--sky)/6 + 24px)}
main.login .skyline{position:absolute;left:50%;bottom:0;z-index:-1;display:block;width:var(--sky);height:auto;transform:translateX(-50%);color:var(--acc2);pointer-events:none;-webkit-mask:linear-gradient(90deg,transparent,black 10%,black 90%,transparent);mask:linear-gradient(90deg,transparent,black 10%,black 90%,transparent)}
.skyline .l,.skyline .r,.skyline .t{fill:currentColor;stroke:currentColor;stroke-opacity:.45;stroke-width:1;stroke-linejoin:round}.skyline .l{fill-opacity:.2}.skyline .r{fill-opacity:.12}.skyline .t{fill-opacity:.06}
.skyline .w{fill:currentColor;fill-opacity:.3}.skyline .m{stroke:currentColor;stroke-width:1.5;stroke-linecap:round}.skyline .ap{fill:currentColor}.skyline .halo{fill:currentColor;fill-opacity:.18}
.skyline .link{fill:none;stroke:currentColor;stroke-width:1.5;stroke-dasharray:4 6;stroke-linecap:round;opacity:.7}
form.box .field-err{margin:8px 0 0;font-size:13px;font-weight:600;color:var(--err)}
form.box input[aria-invalid=true]{border-color:var(--err)}
form.box button[type=submit][disabled]{opacity:.7;cursor:progress}
form.box{width:min(392px,100%);margin:0;padding:36px 32px;background:var(--card);border-radius:18px;border:0;box-shadow:var(--elev)}
form.box .brand{display:flex;align-items:center;gap:12px;margin:0 0 6px}form.box .brand-logo{width:40px;height:40px;display:block;flex:none;fill:var(--acc)}
form.box h1{margin:0}form.box .stage{display:inline-flex;align-items:center;margin-left:auto;padding:2px 8px;border-radius:980px;font-size:12px;font-weight:600;background:var(--chipwarn);color:var(--warn)}form.box .stage[hidden]{display:none}
form.box>p.muted{margin:12px 0 22px;font-size:14px;text-wrap:balance}
form.box .pw{position:relative;display:block}form.box .pw input{padding-right:112px}
form.box .pw .reveal{position:absolute;right:4px;bottom:4px;min-height:36px;height:36px;margin:0;padding:0 12px;border:0;border-radius:980px;background:transparent;color:var(--acc2);font-size:13px}
form.box .pw .reveal:hover:not(:disabled){background:var(--hover)}
form.box .pw-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;margin-top:14px}form.box .pw-head label{margin-top:0}
form.box .forgot{min-height:24px;margin:0;padding:2px 0;border:0;border-radius:4px;background:none;color:var(--acc2);font-size:13px}
form.box .forgot:hover:not(:disabled){background:none;text-decoration:underline;text-underline-offset:3px}
form.box .hint{margin:8px 0 0;padding:10px 12px;border-radius:10px;background:var(--chipadm);font-size:13px;color:var(--fg)}form.box .hint[hidden]{display:none}
form.box label{display:block;font-size:13px;font-weight:500;color:var(--muted);margin-top:14px}
form.box input{width:100%;min-height:44px;padding:10px 14px;margin-top:6px;border-radius:980px;background:var(--card)}
form.box button[type=submit]{width:100%;min-height:44px;margin-top:24px;padding:10px 20px;border-radius:980px;font-weight:500;font-size:15px}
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
@media(max-width:719.98px){main{padding:24px 16px 40px}main.login{padding:24px 16px calc(var(--sky)/6 + 24px)}form.box{max-width:400px;padding:28px 22px}form.box input,form.box button[type=submit]{min-height:48px}form.box .pw .reveal{height:40px;min-height:40px}.card{padding:20px 16px}.card.flush{overflow-x:auto}table{min-width:560px}details.more .pop{right:0}}
@media(pointer:coarse){form.box .forgot{min-height:44px;margin:-10px 0;padding:10px 0}form.box .pw .reveal{height:44px;min-height:44px;bottom:2px}}
@media(max-width:639.98px){main.login{place-items:start center;padding:48px 16px calc(var(--sky)/6 + 24px)}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}.pulse-ring{opacity:.28;transform:none}}</style></head><body>${body}</body></html>`
}
// user: nama yang diketik sebelumnya (galat) tetap terisi; fokus pindah ke kata sandi, jadi cukup ketik ulang sandinya
export const loginPage = (err: string, returnTo = '/', user = '') => {
  const safe = safeReturnTo(returnTo)
  const hidden = safe !== '/' ? `<input type="hidden" name="returnTo" value="${esc(safe)}">` : ''
  const bad = err ? ' aria-invalid="true" aria-describedby="login-err"' : ''
  // Opsi F: tombol teks Tampilkan/Sembunyikan, "Lupa kata sandi?" di samping label (tidak ada alur reset mandiri:
  // membuka petunjuk untuk menghubungi admin jaringan), badge Alpha bila alamat alpha.*, gedung isometrik di bawah.
  const toggle = "var i=document.getElementById('login-pass'),s=i.type==='password';i.type=s?'text':'password';this.setAttribute('aria-pressed',s);this.setAttribute('aria-label',s?'Sembunyikan kata sandi':'Tampilkan kata sandi');this.textContent=s?'Sembunyikan':'Tampilkan'"
  const forgot = "var p=document.getElementById('login-forgot'),o=p.hidden;p.hidden=!o;this.setAttribute('aria-expanded',o)"
  return page('Masuk', `<main class="login"><form class="box" method="post" action="/login" toolname="login" tooldescription="Sign in to Campus NetMap with username and password." onsubmit="var b=this.querySelector('button[type=submit]');b.disabled=true;b.textContent='Memeriksa…'">${hidden}<div class="brand">${LOGO}<h1>Campus NetMap</h1><span class="stage" id="stage" hidden>Alpha</span></div><script>if(/^alpha[.-]/.test(location.hostname))document.getElementById('stage').hidden=false</script><p class="muted">Masuk untuk memantau jaringan kampus.</p><label>Nama pengguna<input name="user" autocomplete="username"${err ? '' : ' autofocus'} required placeholder="mis. budi" value="${esc(user)}"${bad}></label><div class="pw-head"><label for="login-pass">Kata sandi</label><button type="button" class="forgot" aria-expanded="false" aria-controls="login-forgot" onclick="${forgot}">Lupa kata sandi?</button></div><span class="pw"><input id="login-pass" name="pass" type="password" autocomplete="current-password"${err ? ' autofocus' : ''} required${bad}><button type="button" class="reveal" aria-controls="login-pass" aria-label="Tampilkan kata sandi" aria-pressed="false" onclick="${toggle}">Tampilkan</button></span><p id="login-forgot" class="hint" hidden>Kata sandi dan akun diatur oleh admin jaringan. Hubungi admin untuk mengatur ulang kata sandi.</p>${err ? `<p id="login-err" class="field-err" role="alert">${esc(err)}</p>` : ''}<button type="submit">Masuk</button></form>${SKYLINE}</main>`)
}
const html = (res: ServerResponse, code: number, body: string) => { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' }); res.end(body) }
const fail500 = (res: ServerResponse, e: unknown) => { console.error('netmap: auth', e); if (!res.headersSent) { res.writeHead(500, { 'content-type': 'text/plain' }) } res.end('Kesalahan server') }
const redirect = (res: ServerResponse, to: string, cookie?: string) => { res.writeHead(303, { location: to, ...(cookie ? { 'set-cookie': cookie } : {}) }); res.end() }
const body = (req: IncomingMessage) => new Promise<string>((done) => {
  let b = ''
  req.on('data', (c) => { b += c; if (b.length > 4000) req.destroy() })
  req.on('end', () => done(b))
  req.on('close', () => done('')) // dibuang di tengah jalan (terlalu besar): tetap selesai, tidak menggantung
})
const form = (req: IncomingMessage) => body(req).then((b) => new URLSearchParams(b))
// Body JSON objek datar → URLSearchParams, supaya adminAction tetap satu jalur validasi untuk form maupun JSON; selain objek = null
const jsonFields = (req: IncomingMessage) => body(req).then((b) => {
  let o: unknown
  try { o = JSON.parse(b) } catch { return null }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null
  const f = new URLSearchParams()
  for (const [k, v] of Object.entries(o)) if (typeof v === 'string' || typeof v === 'number') f.set(k, String(v))
  return f
})
const json = (res: ServerResponse, code: number, data: unknown, cookie?: string) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) }); res.end(JSON.stringify(data)) }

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
        // Kelola pengguna & akun sendiri kini di SPA (Akses → Pengguna, Akun saya); tautan lama diarahkan ke sana
        if (path === '/admin' || path === '/account') { res.writeHead(302, { location: path === '/admin' ? '/akses?tab=pengguna' : '/akun' }); return void res.end() }
        if (path === '/api/users') {
          if (!can(user, 'admin')) return json(res, 403, { ok: false, message: 'Hanya admin' })
          if (req.method === 'GET') return json(res, 200, users.list())
          if (req.method !== 'POST') return json(res, 405, { ok: false, message: 'Metode tidak didukung' })
          return void jsonFields(req).then((f) => {
            if (!f) return json(res, 400, { ok: false, message: 'Body JSON tidak valid' })
            idempotent(req, res, 'users', () => { const [message, ok] = adminAction(f, user); return [ok ? 200 : 400, { ok, message }] })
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
