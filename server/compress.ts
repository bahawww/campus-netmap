import { brotliCompress, constants, gzip } from 'node:zlib'
import type { IncomingMessage, OutgoingHttpHeaders, ServerResponse } from 'node:http'
import type { Next } from './host.ts'

// Kompresi balasan JSON /api (br > gzip) di lapisan server, jadi semua penulis JSON ikut tanpa diubah satu per satu.
// writeHead ditahan sampai end(): kalau ada write() lebih dulu (SSE/stream) header langsung dilepas tanpa kompresi.
// Tidak menyentuh balasan yang sudah ber-content-encoding, bukan JSON, atau di bawah MIN byte.
export const MIN = 1024

const pick = (accept: string | string[] | undefined) => {
  const a = String(accept ?? '')
  return /\bbr\b/.test(a) ? 'br' : /\bgzip\b/.test(a) ? 'gzip' : null
}

export function compress(req: IncomingMessage, res: ServerResponse, next: Next) {
  const enc = req.method === 'HEAD' || !(req.url ?? '').startsWith('/api/') ? null : pick(req.headers['accept-encoding'])
  if (!enc) return next()
  const { writeHead, write, end } = res
  let held: { code: number; headers: OutgoingHttpHeaders } | null = null
  const release = () => { if (held) { const h = held; held = null; writeHead.call(res, h.code, h.headers) } }
  res.writeHead = ((code: number, a?: unknown, b?: unknown) => {
    const headers = (typeof a === 'string' ? b : a) as OutgoingHttpHeaders | undefined
    if (headers && !Array.isArray(headers) && !res.headersSent) { held = { code, headers: { ...headers } }; return res }
    return writeHead.apply(res, [code, a, b] as never)
  }) as typeof res.writeHead
  res.write = ((...args: unknown[]) => { release(); return write.apply(res, args as never) }) as typeof res.write
  res.end = ((chunk?: unknown, ...rest: unknown[]) => {
    const h = held
    const body = typeof chunk === 'string' ? Buffer.from(chunk) : Buffer.isBuffer(chunk) ? chunk : null
    const type = String(h?.headers['content-type'] ?? '')
    if (!h || !body || body.length < MIN || !type.startsWith('application/json') || h.headers['content-encoding']) {
      release()
      return end.apply(res, [chunk, ...rest] as never)
    }
    const done = (err: Error | null, out: Buffer) => {
      if (err) { release(); return void end.apply(res, [body] as never) }
      const headers = { ...h.headers, 'content-encoding': enc, vary: 'Accept-Encoding', 'content-length': out.length }
      held = null
      writeHead.call(res, h.code, headers)
      end.apply(res, [out] as never)
    }
    if (enc === 'br') brotliCompress(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }, done)
    else gzip(body, done)
    return res
  }) as typeof res.end
  next()
}
