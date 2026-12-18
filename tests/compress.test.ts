import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { compress } from '../server/compress.ts'

const big = JSON.stringify(Array.from({ length: 200 }, (_, i) => ({ id: i, name: `perangkat-${i}` })))
let srv: Server
let port: number
beforeAll(async () => {
  srv = createServer((req, res) => compress(req, res, () => {
    if (req.url === '/api/big') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); return void res.end(big) }
    if (req.url === '/api/small') { res.writeHead(200, { 'content-type': 'application/json' }); return void res.end('{"ok":true}') }
    if (req.url === '/api/stream') { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: x\n\n'); return void res.end(big) }
    if (req.url === '/api/img') { res.writeHead(200, { 'content-type': 'image/png' }); return void res.end(Buffer.alloc(5000)) }
    if (req.url === '/other') { res.writeHead(200, { 'content-type': 'application/json' }); return void res.end(big) }
    res.writeHead(404); res.end()
  }))
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
  port = (srv.address() as AddressInfo).port
})
afterAll(() => void srv.close())

const get = (path: string, enc?: string, method = 'GET') => new Promise<{ headers: Record<string, unknown>; body: Buffer }>((done) => {
  request({ port, path, method, headers: enc ? { 'accept-encoding': enc } : {} }, (r) => {
    const c: Buffer[] = []
    r.on('data', (d: Buffer) => c.push(d)).on('end', () => done({ headers: r.headers, body: Buffer.concat(c) }))
  }).end()
})

describe('kompresi /api', () => {
  it('br untuk JSON besar bila diterima', async () => {
    const r = await get('/api/big', 'gzip, br')
    expect(r.headers['content-encoding']).toBe('br')
    expect(r.headers.vary).toBe('Accept-Encoding')
    expect(r.headers['content-length']).toBe(String(r.body.length))
    expect(r.headers['cache-control']).toBe('no-store')
    expect(brotliDecompressSync(r.body).toString()).toBe(big)
  })
  it('gzip bila br tidak diterima', async () => {
    const r = await get('/api/big', 'gzip')
    expect(r.headers['content-encoding']).toBe('gzip')
    expect(gunzipSync(r.body).toString()).toBe(big)
  })
  it('tanpa Accept-Encoding, kecil, bukan JSON, stream, HEAD, bukan /api: apa adanya', async () => {
    expect((await get('/api/big')).headers['content-encoding']).toBeUndefined()
    expect((await get('/api/small', 'br')).headers['content-encoding']).toBeUndefined()
    expect((await get('/api/img', 'br')).headers['content-encoding']).toBeUndefined()
    expect((await get('/other', 'br')).headers['content-encoding']).toBeUndefined()
    expect((await get('/api/big', 'br', 'HEAD')).headers['content-encoding']).toBeUndefined()
    const s = await get('/api/stream', 'br')
    expect(s.headers['content-encoding']).toBeUndefined()
    expect(s.body.toString()).toBe('data: x\n\n' + big)
  })
})
