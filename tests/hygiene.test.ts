import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Batas ketergantungan kode server (lihat server/host.ts dan server/y.ts)
const files = readdirSync('server').filter((f) => f.endsWith('.ts')).map((f) => [f, readFileSync(`server/${f}`, 'utf8')] as const)
const valueImports = (src: string, mod: string) => [...src.matchAll(new RegExp(`^import (?!type )[^\\n]*from '${mod}'`, 'gm'))].length

describe('batas ketergantungan server', () => {
  it('tidak ada kode server yang mengimpor dari vite (kontrak host = server/host.ts)', () => {
    expect(files.filter(([, s]) => /from 'vite'/.test(s)).map(([f]) => f)).toEqual([])
  })
  it('yjs / y-websocket hanya dimuat lewat server/y.ts (satu instance Yjs)', () => {
    const bad = files.filter(([f, s]) => f !== 'y.ts' && (valueImports(s, 'yjs') || valueImports(s, 'y-websocket[^\']*') || /require\(['"](yjs|y-websocket)/.test(s))).map(([f]) => f)
    expect(bad).toEqual([])
  })
  it('y-websocket dikunci ke 2.x (3.x tidak punya bin/utils)', () => {
    const range = JSON.parse(readFileSync('package.json', 'utf8')).dependencies['y-websocket'] as string
    expect(range).toMatch(/^[~^]?2\./)
    expect(JSON.parse(readFileSync('node_modules/y-websocket/package.json', 'utf8')).version).toMatch(/^2\./)
  })
})

// Asumsi y-websocket diperiksa saat start: server menolak jalan bila dilanggar
const load = (env: Record<string, string>) => spawnSync(process.execPath, ['-e', "import('./server/y.ts').then(() => console.log('OK'))"], { env: { ...process.env, ...env }, encoding: 'utf8' })
describe('pengaman server/y.ts', () => {
  it('normal: termuat', () => { const r = load({}); expect(r.stdout).toContain('OK'); expect(r.status).toBe(0) })
  it('YPERSISTENCE ditolak', () => { const r = load({ YPERSISTENCE: '/tmp/x' }); expect(r.status).not.toBe(0); expect(r.stderr).toContain('YPERSISTENCE tidak didukung') })
  it('GC=false ditolak', () => { const r = load({ GC: 'false' }); expect(r.status).not.toBe(0); expect(r.stderr).toContain('GC=false') })
})
