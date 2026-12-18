import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Duplex } from 'node:stream'

// Kontrak antara plugin server dan host-nya. Host = server mandiri (server/index.ts). Hanya bagian ini yang boleh dipakai plugin, jadi kode server tidak bergantung pada tipe framework.
export type Next = (err?: unknown) => void
export type Handler = (req: IncomingMessage, res: ServerResponse, next: Next) => unknown
export interface ServerHost {
  // gaya connect: use(fn) untuk semua jalur, use('/awalan', fn) memotong awalan dari req.url
  middlewares: { use(fn: Handler): unknown; use(route: string, fn: Handler): unknown }
  // hanya event yang dipakai plugin: upgrade (WebSocket) dan close (hentikan timer)
  httpServer: {
    on(ev: 'upgrade', fn: (req: IncomingMessage, socket: Duplex, head: Buffer) => void): unknown
    on(ev: 'close', fn: () => void): unknown
    prependListener(ev: 'upgrade', fn: (req: IncomingMessage, socket: Duplex, head: Buffer) => void): unknown
  } | null
  config: {
    root: string
    publicDir: string
    logger: { info(msg: string): void; warn(msg: string): void; error(msg: string): void }
  }
}
export interface ServerPlugin {
  name: string
  install(host: ServerHost): void
}
