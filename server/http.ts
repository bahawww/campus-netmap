import type { IncomingMessage, ServerResponse } from 'node:http'

// Pembantu HTTP bersama plugin server: badan JSON maks 10 kB (lebih atau JSON tidak valid = null), balasan JSON tanpa cache.
export const body = (req: IncomingMessage, maxBytes = 10_000) =>
  new Promise<Record<string, unknown> | null>((done) => {
    const chunks: Buffer[] = []
    let bytes = 0
    let settled = false
    const finish = (v: Record<string, unknown> | null) => {
      if (settled) return
      settled = true
      chunks.length = 0
      done(v)
    }
    const stopOverflow = () => {
      finish(null)
      if (typeof req.resume === 'function') req.resume()
    }
    req.on('data', (chunk: Buffer | string) => {
      if (settled) return
      const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      bytes += buf.length
      if (bytes > maxBytes) {
        stopOverflow()
        return
      }
      chunks.push(buf)
    })
    req.on('end', () => {
      if (settled) return
      const raw = Buffer.concat(chunks).toString('utf8').trim()
      if (!raw) {
        finish({})
        return
      }
      try {
        const parsed: unknown = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          finish(null)
          return
        }
        finish(parsed as Record<string, unknown>)
      } catch {
        finish(null)
      }
    })
    req.on('error', () => finish(null))
    req.on('close', () => finish(null))
  })

export const json = (res: ServerResponse, code: number, v: unknown) => {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(v))
}
