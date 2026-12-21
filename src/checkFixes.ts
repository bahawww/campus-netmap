// Perbaikan cepat untuk isu dari checks.ts, dikenali lewat awalan kuncinya. Murni: pemanggil yang menulis ke store.
import type { Issue } from './checks'
import type { Data } from './dataStore'
import { freeIp } from './dataUtil'
import type { VlanDef } from './types'

const IP_KEYS = ['dup-', 'badip-', 'noip-', 'vlancidr-']

export const fixKind = (key: string): 'ip' | 'rename' | null =>
  IP_KEYS.some((p) => key.startsWith(p)) ? 'ip' : key.startsWith('nm-') ? 'rename' : null

function vlanCidrFor(vlans: readonly VlanDef[] | undefined, bid: string, vid: number | undefined): string | undefined {
  if (vid === undefined || !vlans?.length) return undefined
  const match = vlans.find((v) => (v.vid === vid || String(v.id) === String(vid)) && v.building === bid)
    ?? vlans.find((v) => (v.vid === vid || String(v.id) === String(vid)) && !v.building)
  return match?.cidr?.trim() || undefined
}

// IP bebas di subnet VLAN atau lantai masing-masing; untuk IP ganda perangkat pertama tetap memakai IP-nya
export function ipFixes(d: Data, issue: Issue): [string, { ip: string }][] {
  const ids = issue.key.startsWith('dup-') ? issue.ids.slice(1) : issue.ids
  const used = new Set(d.devices.features.map((f) => f.properties.ip.trim()).filter(Boolean))
  return ids.flatMap((id) => {
    const f = d.devices.features.find((x) => x.properties.id === id)
    if (!f) return []
    const cidr = vlanCidrFor(d.vlans, f.properties.building, f.properties.mgmtVlan)
    let ip: string
    if (cidr) {
      try { ip = freeIp(used, f.properties.level, { cidr }) } catch { ip = freeIp(used, f.properties.level) }
    } else {
      ip = freeIp(used, f.properties.level)
    }
    return [[id, { ip }] as [string, { ip: string }]]
  })
}
