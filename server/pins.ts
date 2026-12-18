// Validasi skema entitas pin isu spasial (Y.Map `pins`). Dipisah agar server/validate.ts hanya kait tipis.
export type V = unknown
export const isObj = (v: V): v is Record<string, V> => typeof v === 'object' && v !== null && !Array.isArray(v)
export const num = (v: V) => typeof v === 'number' && Number.isFinite(v)
export const int = (v: V) => Number.isInteger(v) && Math.abs(v as number) <= 1000
const str = (v: V, max: number) => typeof v === 'string' && v.length <= max
export const id = (v: V) => typeof v === 'string' && v.length > 0 && v.length <= 80
export const pt = (v: V) => Array.isArray(v) && (v.length === 2 || (v.length === 3 && num(v[2]))) && num(v[0]) && num(v[1]) && Math.abs(v[0] as number) <= 180 && Math.abs(v[1] as number) <= 90 // elemen ke-3 (ketinggian) opsional, wajib angka
export const opt = (v: V, f: (x: V) => boolean) => v === undefined || v === null || f(v)
export const inRange = (lo: number, hi: number) => (x: V) => num(x) && (x as number) >= lo && (x as number) <= hi

export const PIN_TITLE_MAX = 120
export const PIN_NOTE_MAX = 1000
export const PIN_AUTHOR_MAX = 100

const viewOk = (v: V) =>
  isObj(v) &&
  pt(v.center) &&
  inRange(0, 24)(v.zoom) &&
  inRange(0, 85)(v.pitch) &&
  inRange(-360, 360)(v.bearing) &&
  inRange(0, 5)(v.explode)

export function checkPin(v: Record<string, V>): string | null {
  if (!id(v.id) || !id(v.building) || !int(v.level) || !pt(v.pt)) return 'posisi/id pin tidak valid'
  if (typeof v.title !== 'string' || v.title.length === 0 || v.title.length > PIN_TITLE_MAX) return 'judul pin tidak valid'
  if (!str(v.note, PIN_NOTE_MAX)) return 'catatan pin tidak valid'
  if (v.status !== 'open' && v.status !== 'resolved') return 'status pin tidak valid'
  if (!str(v.author, PIN_AUTHOR_MAX)) return 'penulis pin tidak valid'
  if (!num(v.createdAt) || (v.createdAt as number) < 0) return 'waktu pin tidak valid'
  if (!opt(v.view, viewOk)) return 'sudut kamera pin tidak valid'
  return null
}

// Nama penulis pin dipaksa dari sesi server (seperti log): saat tambah = who.name, saat ubah = penulis semula.
export function expectedPinAuthor(action: string, oldVal: V, whoName: string): string {
  if (action === 'update' && isObj(oldVal) && typeof oldVal.author === 'string') return oldVal.author
  return whoName
}
