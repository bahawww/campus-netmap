import type { IncomingMessage, ServerResponse } from 'node:http'

// Pembantu HTTP bersama plugin server: badan JSON maks 10 kB (lebih = null), balasan JSON tanpa cache.
export const body = (req: IncomingMessage) => new Promise<Record<string, unknown> | null>((done) => {
  let b = ''
  req.on('data', (c) => { if (b.length <= 10_000) b += c; if (b.length > 10_000) { b = ''; done(null) } })
  req.on('end', () => { try { done(JSON.parse(b || '{}')) } catch { done({}) } })
  req.on('close', () => done({}))
})
export const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }
