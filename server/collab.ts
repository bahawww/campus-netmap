import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { resolve } from 'node:path'
import type { ServerPlugin } from './host.ts'
import { WebSocketServer, type WebSocket, type RawData } from 'ws'
import { reqUser, type User } from './auth.ts'
import { bindDoc, doc } from './doc.ts'
import { attachValidator, makeWhoOf } from './validate.ts'
import { MSG_SYNC, SYNC_WRITES, setupWSConnection } from './y.ts'

// Server kolaborasi: WebSocket /collab = dokumen Yjs bersama untuk semua editor, tersimpan di SQLite (lihat doc.ts).
// Viewer hanya menerima: pesan sync yang membawa update (step 2 / update) dari viewer dibuang sebelum sampai ke Yjs.
const conns = new WeakMap<object, User>()

// Pesan y-websocket: varUint jenis, lalu varUint subjenis sync (konstanta dari server/y.ts, semuanya < 128 = satu byte)
const carriesUpdate = (m: Uint8Array) => m.length > 1 && m[0] === MSG_SYNC && SYNC_WRITES.has(m[1])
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
      const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 * 1024 })
      server.httpServer?.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
        if (!req.url?.startsWith('/collab')) return // sisanya (HMR Vite) bukan urusan kita
        // Hanya dari halaman situs ini sendiri (Origin = Host)
        let host = ''
        try { host = new URL(req.headers.origin ?? '').host } catch { /* Origin rusak / "null" */ }
        const user = reqUser(req)
        if (!host || host !== req.headers.host || !user) return void socket.destroy()
        wss.handleUpgrade(req, socket, head, (ws) => {
          conns.set(ws, user)
          const guard = user.role === 'viewer' ? readOnly(ws) : null
          setupWSConnection(ws, req, { docName: 'netmap' })
          if (guard && !guard.wrapped) { server.config.logger.error('netmap: filter viewer tidak terpasang (y-websocket berubah?); koneksi ditutup'); ws.close(1011) }
        })
      })
    },
  }
}
