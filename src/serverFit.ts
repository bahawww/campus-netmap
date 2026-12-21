// Batas teks dan angka validator server (server/validate.ts) diterapkan di titik tulis editor.
// Tanpa ini, nilai yang lewat batas (kode ruangan 41 huruf, kapasitas 200.000, nama 250 huruf) ditolak server dan
// perubahan pengguna dibatalkan diam-diam di semua klien. Batas ini dicek sama dengan validator di tests/serverFit.test.ts.
type O = Record<string, unknown>
type Rule = (v: unknown) => unknown
const cut = (max: number): Rule => (v) => (typeof v === 'string' && v.length > max ? v.slice(0, max) : v)
const clamp = (lo: number, hi: number, round = false): Rule => (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, round ? Math.round(v) : v)) : v)

export const TX_POWER_MIN = 0
export const TX_POWER_MAX = 36
export const clampTxPower = (v: number): number => (Number.isFinite(v) ? Math.min(TX_POWER_MAX, Math.max(TX_POWER_MIN, v)) : v)

export const LIMITS = {
  rooms: { name: cut(200), code: cut(40), use: cut(100), capacity: clamp(0, 100_000) },
  devices: { name: cut(200), ip: cut(100), room: cut(200), model: cut(200), mac: cut(40), notes: cut(5000), librenms: cut(200), rack: cut(40), ports: clamp(0, 1000, true), poeBudgetW: clamp(0, 2000), poeDrawW: clamp(0, 100), channel: clamp(1, 233, true), uPos: clamp(1, 52, true), uHeight: clamp(1, 10, true) },
  links: { portA: cut(40), portB: cut(40), label: cut(200) },
  doors: { width: clamp(0.05, 49.9) },
  buildings: { name: cut(200) },
  floors: { name: cut(100), height: clamp(0.5, 99.9), slabDb: clamp(0, 40) },
  views: { name: cut(80) },
} satisfies Record<string, Record<string, Rule>>

// Objek baru hanya kalau ada yang berubah (pushDiff membandingkan referensi)
function fitObj<T extends O>(o: T, rules: Record<string, Rule>): T {
  let out: O | null = null
  for (const k in rules) if (k in o && o[k] !== undefined) { const nv = rules[k](o[k]); if (nv !== o[k]) (out ??= { ...o })[k] = nv }
  return (out ?? o) as T
}
const fitProps = <T extends { properties: O }>(f: T, rules: Record<string, Rule>): T => { const p = fitObj(f.properties, rules); return p === f.properties ? f : { ...f, properties: p } }

const DEVICE_CLIENT_LIMITS: Record<string, Rule> = { ...LIMITS.devices, txPower: clamp(TX_POWER_MIN, TX_POWER_MAX) }

export function fitServer<T>(kind: string, x: T): T {
  switch (kind) {
    case 'ruangan': return fitProps(x as never, LIMITS.rooms)
    case 'perangkat': return fitProps(x as never, DEVICE_CLIENT_LIMITS)
    case 'pintu': return fitProps(x as never, LIMITS.doors)
    case 'kabel': return fitObj(x as never, LIMITS.links)
    case 'tampilan': return fitObj(x as never, LIMITS.views)
    case 'gedung': {
      const b = fitObj(x as never as O, LIMITS.buildings) as O & { floors?: O[] }
      if (!Array.isArray(b.floors)) return b as T
      const floors = b.floors.map((f) => fitObj(f, LIMITS.floors))
      return (floors.some((f, i) => f !== b.floors![i]) ? { ...b, floors } : b) as T
    }
    default: return x
  }
}
