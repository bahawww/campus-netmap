import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { OidTable } from '../server/vendors/snmp/client'

// Muat fixture JSON di tests/fixtures/vendors; kunci berawalan "_" hanya catatan.
export function fixture<T = Record<string, unknown>>(name: string): T {
  const j = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'vendors', name), 'utf8')) as Record<string, unknown>
  return Object.fromEntries(Object.entries(j).filter(([k]) => !k.startsWith('_'))) as T
}
export const snmpFixture = (name: string) => fixture<OidTable>(name)

// Naikkan counter oktet di tabel SNMP (mensimulasikan sampel berikutnya)
export function bump(t: OidTable, cols: string[], by: number): OidTable {
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, typeof v === 'number' && cols.some((c) => k.startsWith(c + '.')) && v > 0 ? v + by : v]))
}
