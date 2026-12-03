// Perbaikan cepat untuk isu dari checks.ts, dikenali lewat awalan kuncinya. Murni: pemanggil yang menulis ke store.
import type { Issue } from './checks'
import type { Data } from './dataStore'
import { freeIp } from './dataUtil'

const IP_KEYS = ['dup-', 'badip-', 'noip-']

export const fixKind = (key: string): 'ip' | 'rename' | null =>
  IP_KEYS.some((p) => key.startsWith(p)) ? 'ip' : key.startsWith('nm-') ? 'rename' : null

// IP bebas di subnet lantai masing-masing; untuk IP ganda perangkat pertama tetap memakai IP-nya
export function ipFixes(d: Data, issue: Issue): [string, { ip: string }][] {
  const ids = issue.key.startsWith('dup-') ? issue.ids.slice(1) : issue.ids
  const used = new Set(d.devices.features.map((f) => f.properties.ip.trim()))
  return ids.flatMap((id) => {
    const f = d.devices.features.find((x) => x.properties.id === id)
    return f ? [[id, { ip: freeIp(used, f.properties.level) }] as [string, { ip: string }]] : []
  })
}
