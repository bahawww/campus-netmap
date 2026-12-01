import { describe, expect, it } from 'vitest'
import { PROVIDERS } from '../server/metrics/index.ts'
import type { MetricsInput, Topo } from '../server/metrics/provider.ts'
import {
  OID_IFX_TABLE,
  OID_IF_TABLE,
  OID_SYS_DESCR,
  OID_SYS_UPTIME,
  calcUtilPct,
  counterDelta64,
  createSnmpProvider,
  readSnmpConfig,
  snmpProvider,
  toBigInt64,
  type SessionFactory,
  type SnmpTable,
} from '../server/metrics/snmp.ts'

const topo: Topo = {
  buildings: [{ id: 'b1', name: 'Gedung A', floors: [{ level: 0, name: 'Lantai 1' }] }],
  devices: [
    { id: 'r1', name: 'Core-1', type: 'router', ip: '10.0.0.1', building: 'b1', level: 0, room: 'R1' },
    { id: 'sw1', name: 'SW-1', type: 'switch', ip: '10.0.0.2', building: 'b1', level: 0, room: 'R2' },
    { id: 'ap1', name: 'AP-1', type: 'ap', ip: '10.0.0.3', building: 'b1', level: 0, room: 'R3' },
  ],
  links: [
    { id: 'l-mapped', a: 'r1', b: 'sw1', kind: 'fiber', portA: 'Gi0/1', portB: 'Te1/1' },
    { id: 'l-nospeed', a: 'r1', b: 'sw1', kind: 'utp', portA: 'Gi0/2' },
    { id: 'l-unmapped', a: 'sw1', b: 'ap1', kind: 'utp' },
  ],
}

const u64Buf = (n: bigint): Buffer => {
  const buf = Buffer.alloc(8)
  buf.writeBigUInt64BE(n)
  return buf
}

describe('SNMP math & Counter64', () => {
  it('menghitung delta counter 64-bit normal dan wrap 64-bit', () => {
    expect(counterDelta64(100n, 350n)).toBe(250n)
    const max = (1n << 64n) - 1n
    expect(counterDelta64(max - 99n, 50n)).toBe(150n)
    expect(toBigInt64(u64Buf(max - 99n))).toBe(max - 99n)
  })

  it('menghitung utilisasi dari delta oktet, ifHighSpeed, dan dt', () => {
    // 1 Gbps (ifHighSpeed = 1000 Mbps) selama 10 detik = 1.25e9 oktet untuk 100%.
    // 625_000_000 oktet dalam 10 dtk => 50%
    expect(calcUtilPct(1000n, 625_001_000n, 0n, 100n, 1000, 10)).toBe(50)
  })

  it('menangani wrap 64-bit pada kalkulasi utilisasi', () => {
    const max = (1n << 64n) - 1n
    // delta = 125_000_000 oktet dalam 10 dtk pada 1000 Mbps => 10%
    const prev = max - 25_000_000n + 1n
    const curr = 100_000_000n
    expect(calcUtilPct(prev, curr, 0n, 0n, 1000, 10)).toBe(10)
  })

  it('mengembalikan null jika ifHighSpeed hilang, nol, atau dt <= 0', () => {
    expect(calcUtilPct(0n, 1000n, 0n, 0n, null, 10)).toBeNull()
    expect(calcUtilPct(0n, 1000n, 0n, 0n, 0, 10)).toBeNull()
    expect(calcUtilPct(0n, 1000n, 0n, 0n, 1000, 0)).toBeNull()
    expect(calcUtilPct(null, 1000n, null, 1000n, 1000, 10)).toBeNull()
  })
})

describe('SNMP provider & registrasi', () => {
  it('terdaftar di PROVIDERS dengan kunci snmp dan source snmp', () => {
    expect(PROVIDERS.snmp).toBe(snmpProvider)
    expect(PROVIDERS.snmp?.source).toBe('snmp')
    expect(PROVIDERS.dummy?.source).toBe('dummy')
  })

  it('membaca kredensial dari env (v2c & v3)', () => {
    expect(readSnmpConfig({})).toBeNull()
    const v2 = readSnmpConfig({ SNMP_COMMUNITY: 'secret-ro', SNMP_POLL_SEC: '15' })
    expect(v2).toMatchObject({ version: '2c', community: 'secret-ro', pollSec: 15 })
    const v3 = readSnmpConfig({ SNMP_COMMUNITY: 'ignored', SNMP_V3_USER: 'noc', SNMP_V3_AUTH: 'authpass', SNMP_V3_PRIV: 'privpass' })
    expect(v3).toMatchObject({ version: '3', user: 'noc', authKey: 'authpass', privKey: 'privpass' })
  })

  it('memetakan utilisasi link dari interface, menandai unknown jika ifHighSpeed/port hilang, dan tidak membocorkan kredensial', async () => {
    let tick = 0
    const max = (1n << 64n) - 1n
    const mockFactory: SessionFactory = (host) => {
      if (host === '10.0.0.3') {
        return {
          get: async () => { throw new Error('timeout') },
          tableColumns: async () => ({}),
          close: () => {},
        }
      }
      return {
        get: async () => [
          { oid: OID_SYS_DESCR, value: Buffer.from('Cisco IOS-XE 17.9') },
          { oid: OID_SYS_UPTIME, value: 8_640_000 * 5 + tick * 1000 }, // 5 hari + tick
        ],
        tableColumns: async (oid): Promise<SnmpTable> => {
          if (host === '10.0.0.1' && oid === OID_IFX_TABLE) {
            return {
              // Gi0/1: 1000 Mbps, tick 0 -> 1: delta 250_000_000 oktet dalam 10 dtk => 20%
              // tick 1 -> 2: wrap 64-bit, delta 500_000_000 oktet dalam 10 dtk => 40%
              '1': {
                1: Buffer.from('Gi0/1'),
                6: tick === 0 ? u64Buf(1_000n) : tick === 1 ? u64Buf(250_001_000n) : u64Buf(499_999_900n),
                10: tick === 0 ? u64Buf(max - 99n) : tick === 1 ? u64Buf(0n) : u64Buf(100n),
                15: 1000,
              },
              // Gi0/2: tanpa ifHighSpeed (0) -> utilisasi harus unknown
              '2': {
                1: Buffer.from('Gi0/2'),
                6: u64Buf(BigInt(tick + 1) * 1_000_000n),
                10: u64Buf(0n),
                15: 0,
              },
            }
          }
          if (host === '10.0.0.1' && oid === OID_IF_TABLE) {
            return {
              '1': { 2: Buffer.from('GigabitEthernet0/1'), 8: 1, 14: 0, 20: 0 },
              '2': { 2: Buffer.from('GigabitEthernet0/2'), 8: 1, 14: 2, 20: 1 },
            }
          }
          return {}
        },
        close: () => {},
      }
    }

    const secret = 'SUPER_SECRET_SNMP_KEY'
    const provider = createSnmpProvider({ env: { SNMP_COMMUNITY: secret, SNMP_POLL_SEC: '10' }, openSession: mockFactory })
    const t0 = Date.UTC(2026, 10, 28, 5, 0, 0)

    // Poll 1: baseline counter (belum ada delta -> utilisasi unknown)
    await provider.pollOnce(topo, t0)
    const input1: MetricsInput = { topo, live: {}, now: t0 }
    expect(provider.links(input1).every((l) => l.utilPct === 0 && l.note === 'Utilisasi tidak diketahui')).toBe(true)

    // Poll 2 (+10 dtk): Gi0/1 => 20%, Gi0/2 => unknown (ifHighSpeed=0), l-unmapped => unknown (tanpa port)
    tick = 1
    await provider.pollOnce(topo, t0 + 10_000)
    const input2: MetricsInput = { topo, live: {}, now: t0 + 10_000 }
    const links2 = new Map(provider.links(input2).map((l) => [l.id, l]))
    expect(links2.get('l-mapped')).toMatchObject({ utilPct: 20, capacityGbps: 1, note: 'Normal' })
    expect(links2.get('l-nospeed')).toMatchObject({ utilPct: 0, capacityGbps: 0, note: 'Utilisasi tidak diketahui' })
    expect(links2.get('l-unmapped')).toMatchObject({ utilPct: 0, capacityGbps: 0, note: 'Utilisasi tidak diketahui' })

    // Perangkat status & detail jujur
    const devs = new Map(provider.devices(input2).map((d) => [d.id, d]))
    expect(devs.get('r1')?.health).toBe('online')
    expect(devs.get('ap1')?.health).toBe('down')
    const r1Detail = provider.device(input2, 'r1')
    expect(r1Detail?.stats.uptimeDays).toBe(5)
    expect(r1Detail?.stats.cpu).toBe(0)
    expect(r1Detail?.stats.mem).toBe(0)
    expect(r1Detail?.info.model).toBe('Cisco IOS-XE 17.9')
    expect(r1Detail?.ports.total).toBe(2)

    // Metode yang tidak didukung mengembalikan nilai netral/kosong
    expect(provider.anomalies(input2)).toEqual([])
    expect(provider.anomalyHistory(input2)).toEqual({ days: [], items: [], mttrMin: 0, falsePositivePct: 0 })
    expect(provider.access(input2)).toEqual({ users: [], roles: [], activity: [] })
    expect(provider.device(input2, 'tidak-ada')).toBeNull()

    // Kredensial tidak pernah bocor ke output API
    const dumped = JSON.stringify({
      s: provider.summary(input2),
      d: provider.devices(input2),
      det: r1Detail,
      l: provider.links(input2),
      t: provider.throughput(input2, '1h'),
      e: provider.events(input2),
      a: provider.access(input2),
    })
    expect(dumped).not.toContain(secret)
  })
})
