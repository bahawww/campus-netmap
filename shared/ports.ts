// Pembantu port murni tanpa DOM dan tanpa dependensi eksternal.

export interface PortDeviceLike {
  id: string
  ports?: number | null
}

export interface PortLinkLike {
  a: string
  b: string
  kind?: string
  portA?: string
  portB?: string
}

export interface PortUse {
  total: number | null
  used: number
  free: number | null
  pct: number | null
  over: boolean
  loose: number
}

export const portKey = (s?: string): string => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

// Nomor port numerik di ujung label (mendukung port berindeks 0 seperti eth0 atau Gi0/0).
export function portNum(s?: string): number | null {
  const m = /(\d+)\s*$/.exec((s ?? '').trim())
  return m ? Number(m[1]) : null
}

// Bentrok hanya bila dua label port yang dinormalisasi sama persis (Gi1/0/1 != Gi2/0/1).
export const portClash = (labels: readonly (string | undefined)[]): boolean => {
  const keys = labels.map(portKey)
  return new Set(keys).size < keys.length
}

// Kapasitas port: wireless tidak memakan port; ports <= 0 dianggap belum diisi; used = keys.size + loose.
export function portUsage(dev: PortDeviceLike, links: readonly PortLinkLike[]): PortUse {
  const keys = new Set<string>()
  let loose = 0
  for (const l of links) {
    if (l.kind === 'wireless' || (l.a !== dev.id && l.b !== dev.id)) continue
    const k = portKey(l.a === dev.id ? l.portA : l.portB)
    if (k) keys.add(k)
    else loose++
  }
  const used = keys.size + loose
  const total = dev.ports !== undefined && dev.ports !== null && dev.ports > 0 ? dev.ports : null
  return {
    total,
    used,
    free: total === null ? null : Math.max(0, total - used),
    pct: total === null ? null : (used / total) * 100,
    over: total !== null && used > total,
    loose,
  }
}
