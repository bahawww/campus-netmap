import { EventEmitter } from 'node:events'
import http from 'node:http'
import type { IncomingMessage } from 'node:http'
import { body } from '../../server/http.ts'

class MockReq extends EventEmitter {
  resumed = false
  resume() {
    this.resumed = true
    return this
  }
}

const asReq = (r: MockReq) => r as unknown as IncomingMessage

describe('server/http body parser', () => {
  it('mengembalikan null untuk JSON tidak valid dan nilai bukan objek', async () => {
    for (const raw of ['{rusak', 'not-json', '123', '"teks"', 'null', '[1,2,3]']) {
      const req = new MockReq()
      const p = body(asReq(req))
      req.emit('data', Buffer.from(raw, 'utf8'))
      req.emit('end')
      expect(await p).toBeNull()
    }
  })

  it('mengembalikan objek kosong untuk badan kosong dan objek terurai untuk JSON valid', async () => {
    const empty = new MockReq()
    const pEmpty = body(asReq(empty))
    empty.emit('end')
    expect(await pEmpty).toEqual({})

    const valid = new MockReq()
    const pValid = body(asReq(valid))
    valid.emit('data', Buffer.from('{"ok":true,"n":42}', 'utf8'))
    valid.emit('end')
    expect(await pValid).toEqual({ ok: true, n: 42 })
  })

  it('mengembalikan null saat stream ditutup sebelum end atau error', async () => {
    const closed = new MockReq()
    const pClosed = body(asReq(closed))
    closed.emit('data', Buffer.from('{"a":', 'utf8'))
    closed.emit('close')
    expect(await pClosed).toBeNull()

    const errored = new MockReq()
    const pErr = body(asReq(errored))
    errored.emit('error', new Error('reset'))
    expect(await pErr).toBeNull()
  })

  it('langsung berhenti mengakumulasi dan memanggil resume saat payload melewati batas byte (termasuk UTF-8 multibyte)', async () => {
    const req = new MockReq()
    const p = body(asReq(req), 10)
    // 4 emoji = 16 byte UTF-8 walaupun string.length hanya 8
    const chunk1 = Buffer.from('😀😀😀😀', 'utf8')
    const chunk2 = Buffer.from('ekstra-data-setelah-overflow', 'utf8')
    req.emit('data', chunk1)
    expect(req.resumed).toBe(true)
    req.emit('data', chunk2)
    req.emit('end')
    expect(await p).toBeNull()
  })

  it('mengembalikan HTTP 413 bersih pada server HTTP nyata saat payload kebesaran', async () => {
    const srv = http.createServer(async (req, res) => {
      const b = await body(req, 32)
      if (!b) {
        res.writeHead(413, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: 'terlalu besar' }))
        return
      }
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify(b))
    })
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve))
    try {
      const addr = srv.address() as { port: number }
      const status = await new Promise<number>((resolve, reject) => {
        const req = http.request(
          { host: '127.0.0.1', port: addr.port, method: 'POST', headers: { 'content-type': 'application/json' } },
          (res) => {
            res.resume()
            res.on('end', () => resolve(res.statusCode ?? 0))
          },
        )
        req.on('error', reject)
        req.end(JSON.stringify({ pad: 'x'.repeat(2048) }))
      })
      expect(status).toBe(413)
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()))
    }
  })
})
