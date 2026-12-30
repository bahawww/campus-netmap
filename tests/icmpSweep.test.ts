import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

let S: typeof import('../server/icmpSweep.ts')

beforeAll(async () => {
  S = await import('../server/icmpSweep.ts')
})

describe('icmp sweep parser and reachability', () => {
  it('parses UP rtt and DOWN lines and ignores junk', () => {
    const rows = S.parseSweepOutput('127.0.0.1 UP 0.057\n192.0.2.1 DOWN\nnoise\n10.0.0.1 UP 12.5\n')
    expect(rows).toEqual([
      { ip: '127.0.0.1', ok: true, rtt: 0.057 },
      { ip: '192.0.2.1', ok: false },
      { ip: '10.0.0.1', ok: true, rtt: 12.5 },
    ])
  })

  it('pings localhost up with an RTT and a documentation address down', async () => {
    const up = await S.pingOne('127.0.0.1')
    expect(up.ok).toBe(true)
    expect(typeof up.rtt).toBe('number')
    const down = await S.pingOne('192.0.2.1')
    expect(down.ok).toBe(false)
  }, 10_000)

  it('finishes a mixed sweep without hanging past the miss timeout', async () => {
    const t1 = Date.now()
    const rows = await S.sweepIps(['127.0.0.1', '192.0.2.1', '127.0.0.1'])
    const sweepMs = Date.now() - t1
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ ip: '127.0.0.1', ok: true })
    expect(rows[1]).toMatchObject({ ip: '192.0.2.1', ok: false })
    expect(rows[2]).toMatchObject({ ip: '127.0.0.1', ok: true })
    expect(sweepMs).toBeLessThan(6000)
  }, 15_000)

  it('rejects targets that fail IP_OK instead of spawning ping', async () => {
    await expect(S.sweepIps(['-n', '10.0.0.1;id'])).resolves.toEqual([
      { ip: '-n', ok: false },
      { ip: '10.0.0.1;id', ok: false },
    ])
  })
})

describe('icmp-sweep helper binary', () => {
  it('compiles and, when ICMP datagram sockets work, matches pingOne on localhost', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'icmp-sweep-'))
    const bin = join(dir, 'icmp-sweep')
    execFileSync('gcc', ['-O2', '-o', bin, 'scripts/icmp-sweep.c'], { cwd: join(import.meta.dirname, '..') })
    let helperOk = false
    try {
      const t0 = Date.now()
      const out = execFileSync(bin, ['-t', '2000'], { input: '127.0.0.1\n192.0.2.1\n', encoding: 'utf8', timeout: 5000, stdio: ['pipe', 'pipe', 'pipe'] })
      const wall = Date.now() - t0
      helperOk = true
      const rows = S.parseSweepOutput(out)
      expect(rows[0]).toMatchObject({ ip: '127.0.0.1', ok: true })
      expect(rows[1]).toMatchObject({ ip: '192.0.2.1', ok: false })
      expect(wall).toBeGreaterThanOrEqual(1500)
      expect(wall).toBeLessThan(4500)
    } catch (e) {
      const err = e as { status?: number }
      expect(err.status).toBe(3)
    }
    if (helperOk) {
      const prev = process.env.NETMAP_ICMP_SWEEP
      process.env.NETMAP_ICMP_SWEEP = bin
      try {
        const rows = await S.sweepIps(['127.0.0.1', '192.0.2.1'])
        expect(rows[0]?.ok).toBe(true)
        expect(rows[1]?.ok).toBe(false)
      } finally {
        if (prev === undefined) delete process.env.NETMAP_ICMP_SWEEP
        else process.env.NETMAP_ICMP_SWEEP = prev
      }
    }
  }, 15_000)
})
