import { EventEmitter } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Handler } from '../server/host.ts'

const calls: { file: string; args: string[] }[] = []
vi.mock('node:child_process', () => ({
  execFile: (file: string, args: string[], _o: unknown, done: (e: unknown, out: string, err: string) => void) => { calls.push({ file, args }); done(null, `keluaran ${file}`, '') },
}))
const devices = [
  { id: 'rt', name: 'RT', type: 'router', ip: '10.0.0.1', building: 'A', level: 0, room: '' },
  { id: 'sw', name: 'SW', type: 'switch', ip: '10.0.0.2', building: 'A', level: 0, room: '' },
  { id: 'ap', name: 'AP', type: 'ap', ip: '10.0.0.3', building: 'A', level: 0, room: '' },
  { id: 'jahat', name: 'X', type: 'ap', ip: '-f 10.0.0.9; rm -rf /', building: 'A', level: 0, room: '' },
]
const links = [{ id: 'l1', a: 'rt', b: 'sw' }, { id: 'l2', a: 'ap', b: 'sw' }]
vi.mock('../server/metrics/index.ts', () => ({ readTopo: () => ({ buildings: [], devices, links }) }))

let C: typeof import('../server/console.ts')
let db: typeof import('../server/db.ts').db
let handler: Handler
beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-console-'))
  C = await import('../server/console.ts')
  ;({ db } = await import('../server/db.ts'))
  C.diagnostics().install({ middlewares: { use: (_: unknown, fn?: Handler) => { handler = fn! } } } as never)
})

async function call(role: string | null, method: string, url: string, payload?: object) {
  const req = Object.assign(new EventEmitter(), { method, url, user: role ? { id: 1, username: role, name: role, role } : null })
  let status = 0, out = ''
  const res = { writeHead: (c: number) => { status = c }, end: (s: string) => { out = s } }
  const p = handler(req as never, res as never, () => {})
  if (payload) req.emit('data', JSON.stringify(payload))
  req.emit('end')
  await p
  return { status, body: JSON.parse(out) }
}

describe('konsol diagnosis', () => {
  it('hanya admin', async () => {
    for (const role of [null, 'viewer', 'editor']) {
      expect((await call(role, 'GET', '/sw')).status).toBe(403)
      expect((await call(role, 'POST', '/sw', { command: 'ping' })).status).toBe(403)
    }
    expect(calls).toEqual([])
  })

  it('menjalankan perintah dari daftar tetap dengan argv, dan mencatatnya di audit', async () => {
    const r = await call('admin', 'POST', '/sw', { command: 'ping' })
    expect(r).toMatchObject({ status: 200, body: { ok: true, line: 'ping -c 4 -W 2 10.0.0.2' } })
    expect(calls.at(-1)).toEqual({ file: 'ping', args: ['-c', '4', '-W', '2', '10.0.0.2'] })
    expect(db.prepare("SELECT user, action, target, detail FROM audit WHERE action = 'konsol.jalankan'").all()).toEqual([{ user: 'admin', action: 'konsol.jalankan', target: 'sw', detail: 'ping -c 4 -W 2 10.0.0.2' }])
  })

  it('uplink = tetangga ke arah router', async () => {
    expect((await call('admin', 'POST', '/ap', { command: 'ping-uplink' })).body.line).toBe('ping -c 4 -W 2 10.0.0.2')
    expect((await call('admin', 'GET', '/rt')).body.commands.map((c: { id: string }) => c.id)).not.toContain('ping-uplink')
  })

  it('uplink lewat AP hanya bila tidak ada jalur lain (jembatan nirkabel)', () => {
    const dev = (id: string, type: string) => ({ id, type }) as never
    const link = (a: string, b: string) => ({ a, b }) as never
    const devices = [dev('r', 'router'), dev('a', 'ap'), dev('b', 'ap'), dev('s', 'switch')]
    expect(C.uplink('s', { devices, links: [link('r', 'a'), link('a', 'b'), link('b', 's')] })?.id).toBe('b')
    expect(C.uplink('s', { devices, links: [link('r', 'a'), link('a', 's'), link('r', 'b'), link('b', 's')] })?.id).toBeDefined()
    const wired = [...devices, dev('w1', 'switch'), dev('w2', 'switch')]
    expect(C.uplink('s', { devices: wired, links: [link('r', 'w1'), link('w1', 'w2'), link('w2', 's'), link('r', 'a'), link('a', 's')] })?.id).toBe('w2')
  })

  it('menolak perintah di luar daftar dan IP yang bukan alamat IP', async () => {
    const before = calls.length
    for (const command of ['rm', 'ping; rm', 'toString', '__proto__', 1]) expect((await call('admin', 'POST', '/sw', { command })).status).toBe(400)
    expect((await call('admin', 'POST', '/jahat', { command: 'ping' })).status).toBe(400)
    expect((await call('admin', 'POST', '/tidak-ada', { command: 'ping' })).status).toBe(404)
    expect((await call('admin', 'GET', '/jahat')).body.commands).toEqual([])
    expect(calls.length).toBe(before)
  })
})
