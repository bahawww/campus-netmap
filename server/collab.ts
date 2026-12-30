import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { resolve } from 'node:path'
import type { ServerPlugin } from './host.ts'
import { WebSocketServer, type WebSocket, type RawData } from 'ws'
import { audit } from './audit.ts'
import { onRevoke, reqUser, userOf, type User } from './auth.ts'
import { bindDoc, doc } from './doc.ts'
import { attachValidator, makeWhoOf } from './validate.ts'
import { MSG_SYNC, SYNC_WRITES, setupWSConnection } from './y.ts'

// Server kolaborasi: WebSocket /collab = dokumen Yjs bersama untuk semua editor, tersimpan di SQLite (lihat doc.ts).
// Viewer hanya menerima: pesan sync yang membawa update (step 2 / update) dari viewer dibuang sebelum sampai ke Yjs.
const conns = new WeakMap<object, User>()
// Socket terbuka per pengguna: dutup saat akun dinonaktifkan, diturunkan peran, atau kata sandinya diganti
const sockets = new Map<number, Set<WebSocket>>()
// Sesi dicek ulang berkala (audit S5): sesi yang kedaluwarsa atau dihapus dari tabel sessions, atau peran yang berubah, menutup socket
const RECHECK_MS = Math.max(50, Number(process.env.NETMAP_COLLAB_RECHECK_MS) || 60_000)

/** Origin transaksi atas nama pengguna dari luar WebSocket (mis. AI lewat MCP). Didaftarkan di conns supaya validator
 *  mengenali pelakunya dan memeriksa setiap entitas seperti suntingan editor biasa (origin tak terdaftar = ditolak). */
export function agentOrigin(user: User, via: string): object {
  const origin = { via, user: user.username }
  conns.set(origin, user)
  return origin
}

// Pesan y-websocket: varUint jenis, lalu varUint subjenis sync (konstanta dari server/y.ts, semuanya < 128 = satu byte)
// Dibaca seperti lib0 readVarUint (byte lanjutan 0x80 boleh berulang, termasuk bentuk tidak kanonik seperti 80 00), supaya filter dan Yjs membaca pesan yang sama.
function varUint(m: Uint8Array, at: number): [number, number] | null {
  let n = 0, mul = 1
  for (let i = at; i < m.length && i < at + 8; i++) {
    n += (m[i] & 0x7f) * mul
    if (m[i] < 0x80) return [n, i + 1]
    mul *= 128
  }
  return null
}
const carriesUpdate = (m: Uint8Array) => {
  const kind = varUint(m, 0)
  if (!kind) return true // tidak terbaca: buang saja
  const sub = kind[0] === MSG_SYNC ? varUint(m, kind[1]) : null
  return kind[0] === MSG_SYNC && (!sub || SYNC_WRITES.has(sub[0]))
}
const bytes = (d: RawData) => (d instanceof ArrayBuffer ? new Uint8Array(d) : Array.isArray(d) ? new Uint8Array(Buffer.concat(d)) : new Uint8Array(d))

// Bungkus pendaftaran listener 'message' supaya pesan tulis dari viewer dibuang. Hasil = sudahkah listener terbungkus;
// bila setupWSConnection ternyata tidak mendaftar lewat ws.on (versi y-websocket lain), koneksi viewer ditutup.
function readOnly(ws: WebSocket) {
  const state = { wrapped: false }
  const on = ws.on.bind(ws)
  ws.on = ((ev: string, fn: (...a: unknown[]) => void) => {
    if (ev !== 'message') return on(ev, fn)
    state.wrapped = true
    return on(ev, (d: RawData, ...rest: unknown[]) => { if (!carriesUpdate(bytes(d))) fn(d, ...rest) })
  }) as WebSocket['on']
  return state
}

export function collab(): ServerPlugin {
  return {
    name: 'netmap-collab',
    install(server) {
      const log = (s: string) => server.config.logger.info(s)
      bindDoc(resolve(server.config.publicDir || resolve(server.config.root, 'public'), 'data'), log)
      attachValidator(doc, makeWhoOf(conns), (s) => server.config.logger.warn(s))
      onRevoke((id) => { for (const ws of sockets.get(id) ?? []) ws.close(4401, 'sesi dicabut') })
      // 8MB: dokumen asli ~200KB, batas entitas di validate.ts memuat sync penuh jauh di bawah ini; 32MB hanya memperbesar celah memori
      // permessage-deflate: sync pertama ~540KB tanpa kompresi; gzip ~4–7x. ws mengembangkan payload sebelum event message, jadi filter viewer tetap melihat bingkai biasa.
      // threshold hanya berlaku tanpa context takeover: bingkai kecil (update Yjs, awareness) tetap tanpa kompresi supaya editor tidak tersendat dan koordinat klik tidak basi.
      const wss = new WebSocketServer({
        noServer: true,
        maxPayload: 8 * 1024 * 1024,
        perMessageDeflate: { threshold: 1024, serverNoContextTakeover: true, clientNoContextTakeover: true },
      })
      server.httpServer?.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
        if (!req.url?.startsWith('/collab')) return // sisanya (HMR Next /_next/*) bukan urusan kita
        // Hanya dari halaman situs ini sendiri (Origin = Host)
        let host = ''
        try { host = new URL(req.headers.origin ?? '').host } catch { /* Origin rusak / "null" */ }
        const user = reqUser(req)
        if (!host || host !== req.headers.host || !user) return void socket.destroy()
        wss.handleUpgrade(req, socket, head, (ws) => {
          conns.set(ws, user)
          const mine = sockets.get(user.id) ?? new Set<WebSocket>()
          mine.add(ws)
          sockets.set(user.id, mine)
          // Audit ringkas per sesi: hitung update Yjs dari socket ini (origin = ws), catat sekali saat ditutup bila ada perubahan
          let edits = 0
          const t0 = Date.now(), onUpdate = (_u: Uint8Array, origin: unknown) => { if (origin === ws) edits++ }
          doc.on('update', onUpdate)
          const recheck = setInterval(() => {
            const now = userOf(req)
            if (!now || now.id !== user.id || now.role !== user.role || JSON.stringify(now.allowedBuildings ?? null) !== JSON.stringify(user.allowedBuildings ?? null)) ws.close(4401, 'sesi berakhir')
          }, RECHECK_MS)
          recheck.unref?.()
          ws.on('close', () => {
            clearInterval(recheck)
            doc.off('update', onUpdate)
            if (edits) audit(user, 'peta.edit', null, `${edits} perubahan, ${Math.max(1, Math.round((Date.now() - t0) / 60_000))} menit`)
            mine.delete(ws); if (!mine.size && sockets.get(user.id) === mine) sockets.delete(user.id)
          })
          const guard = user.role === 'viewer' ? readOnly(ws) : null
          setupWSConnection(ws, req, { docName: 'netmap' })
          if (guard && !guard.wrapped) { server.config.logger.error('netmap: filter viewer tidak terpasang (y-websocket berubah?); koneksi ditutup'); ws.close(1011) }
        })
      })
    },
  }
}
