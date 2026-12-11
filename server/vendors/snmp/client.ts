// Klien SNMP minimal yang dipakai adapter: get beberapa OID skalar dan walk satu subtree.
// Dua implementasi: net-snmp.ts (perangkat asli, UDP) dan FixtureSnmpClient (tes dan mode mock).
// Adapter hanya bergantung pada interface ini, jadi parser MIB yang sama dites dengan fixture dan dipakai di produksi.

export type SnmpValue = string | number | bigint | Buffer | null
export interface Varbind { oid: string; value: SnmpValue }
export interface SnmpClient {
  get(oids: string[]): Promise<Map<string, SnmpValue>> // OID yang tidak ada (noSuchObject) tidak masuk map
  walk(base: string): Promise<Varbind[]> // urut OID; subtree kosong = []
  close(): void
}

const parts = (oid: string) => oid.split('.').map(Number)
export function cmpOid(a: string, b: string): number {
  const x = parts(a), y = parts(b)
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i]
  return x.length - y.length
}
export const under = (oid: string, base: string) => oid.startsWith(base + '.')

// Tabel fixture: { "1.3.6.1.2.1.1.5.0": "sw-core", … }. Nilai hex "0x…" jadi Buffer (octet string biner seperti alamat CDP).
export type OidTable = Record<string, string | number | null>
export class FixtureSnmpClient implements SnmpClient {
  private rows: [string, SnmpValue][]
  private failWith?: string
  constructor(table: OidTable, failWith?: string) {
    this.failWith = failWith
    this.rows = Object.entries(table)
      .map(([k, v]): [string, SnmpValue] => [k.replace(/^\./, ''), typeof v === 'string' && /^0x[0-9a-f]*$/i.test(v) ? Buffer.from(v.slice(2), 'hex') : v])
      .sort((a, b) => cmpOid(a[0], b[0]))
  }
  async get(oids: string[]) {
    if (this.failWith) throw new Error(this.failWith)
    const m = new Map<string, SnmpValue>()
    for (const o of oids) { const r = this.rows.find(([k]) => k === o); if (r) m.set(o, r[1]) }
    return m
  }
  async walk(base: string) {
    if (this.failWith) throw new Error(this.failWith)
    return this.rows.filter(([k]) => under(k, base)).map(([oid, value]) => ({ oid, value }))
  }
  close() {}
}

// ---- Konversi nilai SNMP
// Counter64 dari net-snmp berupa Buffer big-endian (panjang 1..8); octet string juga Buffer.
export function toNum(v: SnmpValue | undefined): number | null {
  if (v === null || v === undefined) return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'bigint') return Number(v)
  if (Buffer.isBuffer(v)) {
    if (v.length === 0 || v.length > 8) return null
    let n = 0n
    for (const b of v) n = (n << 8n) | BigInt(b)
    return Number(n)
  }
  const n = Number(v)
  return v.trim() !== '' && Number.isFinite(n) ? n : null
}
const printable = (b: Buffer) => b.every((c) => c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127) || c >= 0xc2)
export function toStr(v: SnmpValue | undefined): string | null {
  if (v === null || v === undefined) return null
  if (Buffer.isBuffer(v)) return printable(v) ? v.toString('utf8').replace(/\0+$/, '') : v.toString('hex').replace(/(..)(?!$)/g, '$1:')
  return String(v)
}
// Alamat IPv4 dari octet string 4 byte (cdpCacheAddress) atau teks
export function toIp(v: SnmpValue | undefined): string | null {
  if (Buffer.isBuffer(v) && v.length === 4) return [...v].join('.')
  const s = toStr(v)
  return s && /^\d{1,3}(\.\d{1,3}){3}$/.test(s) ? s : null
}

// Walk satu kolom tabel → Map<indeks, nilai>, indeks = sisa OID setelah kolom ("3", atau "0.5.1" untuk LLDP)
export async function column(c: SnmpClient, col: string): Promise<Map<string, SnmpValue>> {
  const out = new Map<string, SnmpValue>()
  for (const vb of await c.walk(col)) out.set(vb.oid.slice(col.length + 1), vb.value)
  return out
}
