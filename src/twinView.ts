import { DEFAULT_SECTION, type SectionRange, type SectionState } from './components/twin3dSection'
import { EXPLODE_DEFAULT, EXPLODE_MAX } from './links'
import type { ColorMode } from './telemetry'

export type TwinViewMode = 'terurai' | 'tembus' | 'potong'
export const TWIN_VIEW_MODES = ['terurai', 'tembus', 'potong'] as const
export const TWIN_COLOR_MODES: readonly ColorMode[] = ['status', 'util', 'latency', 'kind']
export type TraceSel = { kind: 'dev' | 'cable'; id: string }

export const VIEW_NAME_MAX = 80
export const VIEW_ID_MAX = 80
export const VIEW_LEVEL_MAX = 200
export const VIEW_ZOOM_MIN = 1
export const VIEW_ZOOM_MAX = 22
export const VIEW_PITCH_MAX = 75

export interface TwinViewState {
  bid: string
  level: number
  is3d: boolean
  mode: TwinViewMode
  explode: number
  showCoverage: boolean
  showLinks: boolean
  traceSel: TraceSel | null
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
  colorMode: ColorMode
  section: SectionState
}

export interface TwinView extends TwinViewState {
  id: string
  name: string
}

export const TWIN_VIEW_QUERY_KEYS = [
  'b', 'floor', '3d', 'm', 'ex', 'cov', 'lnk', 'tr', 'lat', 'lng', 'z', 'p', 'br', 'cm', 'sec',
] as const

const hasCtrl = (s: string) => {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 32 || c === 127) return true
  }
  return false
}
const round = (n: number, d: number) => {
  const k = 10 ** d
  const v = Math.round(n * k) / k
  return Object.is(v, -0) ? 0 : v
}
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const normBearing = (b: number) => {
  if (!Number.isFinite(b)) return 0
  let v = ((b + 180) % 360 + 360) % 360 - 180
  if (v === -180 && b > 0) v = 180
  return round(v, 1)
}
const safeId = (v: unknown, max = VIEW_ID_MAX): string | null =>
  typeof v === 'string' && v.length > 0 && v.length <= max && !hasCtrl(v) ? v : null

const normRange = (r: SectionRange | undefined, def: SectionRange): SectionRange => {
  const min = round(clamp(Number.isFinite(r?.min) ? r!.min : def.min, 0, 1), 2)
  const max = round(clamp(Number.isFinite(r?.max) ? r!.max : def.max, 0, 1), 2)
  return { on: typeof r?.on === 'boolean' ? r.on : def.on, min: Math.min(min, max), max }
}
const normSection = (s: SectionState | undefined): SectionState => ({
  active: Boolean(s?.active),
  box: Boolean(s?.box),
  x: normRange(s?.x, DEFAULT_SECTION.x),
  y: normRange(s?.y, DEFAULT_SECTION.y),
  z: normRange(s?.z, DEFAULT_SECTION.z),
})

// Normalisasi state tampilan ke presisi kanonik yang juga dipakai oleh kodek query string
export function normalizeTwinView(v: TwinViewState): TwinViewState {
  const bid = safeId(v.bid) ?? ''
  const level = Number.isInteger(v.level) ? clamp(v.level, 0, VIEW_LEVEL_MAX) : 0
  const mode: TwinViewMode = (TWIN_VIEW_MODES as readonly string[]).includes(v.mode) ? v.mode : 'terurai'
  const explode = round(clamp(Number.isFinite(v.explode) ? v.explode : EXPLODE_DEFAULT, 0, EXPLODE_MAX), 2)
  const traceSel = v.traceSel && (v.traceSel.kind === 'dev' || v.traceSel.kind === 'cable') && safeId(v.traceSel.id)
    ? { kind: v.traceSel.kind, id: v.traceSel.id }
    : null
  const lng = round(clamp(Number.isFinite(v.center[0]) ? v.center[0] : 0, -180, 180), 6)
  const lat = round(clamp(Number.isFinite(v.center[1]) ? v.center[1] : 0, -90, 90), 6)
  const zoom = round(clamp(Number.isFinite(v.zoom) ? v.zoom : 17, VIEW_ZOOM_MIN, VIEW_ZOOM_MAX), 2)
  const pitch = round(clamp(Number.isFinite(v.pitch) ? v.pitch : 0, 0, VIEW_PITCH_MAX), 1)
  const bearing = normBearing(v.bearing)
  const colorMode: ColorMode = (TWIN_COLOR_MODES as readonly string[]).includes(v.colorMode) ? v.colorMode : 'status'
  const section = normSection(v.section)
  return {
    bid,
    level: bid ? level : 0,
    is3d: Boolean(v.is3d),
    mode,
    explode,
    showCoverage: Boolean(v.showCoverage),
    showLinks: Boolean(v.showLinks),
    traceSel,
    center: [lng, lat],
    zoom,
    pitch,
    bearing,
    colorMode,
    section,
  }
}

export const TWIN_VIEW_DEFAULT: TwinViewState = {
  bid: '',
  level: 0,
  is3d: false,
  mode: 'terurai',
  explode: EXPLODE_DEFAULT,
  showCoverage: false,
  showLinks: true,
  traceSel: null,
  center: [110.43417, -7.05281],
  zoom: 17,
  pitch: 0,
  bearing: 0,
  colorMode: 'status',
  section: DEFAULT_SECTION,
}

export function resolveTwinView(patch: Partial<TwinViewState>, base: TwinViewState = TWIN_VIEW_DEFAULT): TwinViewState {
  return normalizeTwinView({
    ...base,
    ...patch,
    bid: patch.bid !== undefined ? patch.bid : base.bid,
    level: patch.level !== undefined ? patch.level : base.level,
    traceSel: patch.traceSel !== undefined ? patch.traceSel : base.traceSel,
    center: patch.center ?? base.center,
    colorMode: patch.colorMode !== undefined ? patch.colorMode : base.colorMode,
    section: patch.section !== undefined ? patch.section : base.section,
  })
}

// Encode state tampilan ke query string pendek (tanpa '?'). Field tak valid / di luar batas diabaikan atau dinormalisasi.
export function encodeTwinView(v: Partial<TwinViewState>): string {
  const q = new URLSearchParams()
  const bid = v.bid !== undefined ? safeId(v.bid) : null
  if (bid) q.set('b', bid)
  if (v.level !== undefined && Number.isInteger(v.level) && v.level >= 0 && v.level <= VIEW_LEVEL_MAX && (bid || v.bid === undefined)) {
    q.set('floor', String(v.level))
  }
  if (typeof v.is3d === 'boolean') q.set('3d', v.is3d ? '1' : '0')
  if (v.mode !== undefined && (TWIN_VIEW_MODES as readonly string[]).includes(v.mode)) q.set('m', v.mode)
  if (v.explode !== undefined && Number.isFinite(v.explode)) q.set('ex', String(round(clamp(v.explode, 0, EXPLODE_MAX), 2)))
  if (typeof v.showCoverage === 'boolean') q.set('cov', v.showCoverage ? '1' : '0')
  if (typeof v.showLinks === 'boolean') q.set('lnk', v.showLinks ? '1' : '0')
  if (v.traceSel && (v.traceSel.kind === 'dev' || v.traceSel.kind === 'cable')) {
    const tid = safeId(v.traceSel.id)
    if (tid) q.set('tr', `${v.traceSel.kind === 'dev' ? 'd' : 'c'}:${tid}`)
  }
  if (Array.isArray(v.center) && v.center.length === 2 && Number.isFinite(v.center[0]) && Number.isFinite(v.center[1])) {
    q.set('lat', String(round(clamp(v.center[1], -90, 90), 6)))
    q.set('lng', String(round(clamp(v.center[0], -180, 180), 6)))
  }
  if (v.zoom !== undefined && Number.isFinite(v.zoom)) q.set('z', String(round(clamp(v.zoom, VIEW_ZOOM_MIN, VIEW_ZOOM_MAX), 2)))
  if (v.pitch !== undefined && Number.isFinite(v.pitch)) q.set('p', String(round(clamp(v.pitch, 0, VIEW_PITCH_MAX), 1)))
  if (v.bearing !== undefined && Number.isFinite(v.bearing)) q.set('br', String(normBearing(v.bearing)))
  if (v.colorMode !== undefined && (TWIN_COLOR_MODES as readonly string[]).includes(v.colorMode)) q.set('cm', v.colorMode)
  if (v.section && typeof v.section === 'object') {
    const s = normSection(v.section)
    q.set('sec', [
      s.active ? 1 : 0, s.box ? 1 : 0,
      s.x.on ? 1 : 0, s.x.min, s.x.max,
      s.y.on ? 1 : 0, s.y.min, s.y.max,
      s.z.on ? 1 : 0, s.z.min, s.z.max,
    ].join('_'))
  }
  return q.toString()
}

const strictNum = (raw: string | null, lo: number, hi: number): number | undefined => {
  if (raw === null || raw === '' || raw.trim() !== raw) return undefined
  const n = Number(raw)
  return Number.isFinite(n) && n >= lo && n <= hi ? n : undefined
}
const strictBool = (raw: string | null): boolean | undefined => (raw === '1' ? true : raw === '0' ? false : undefined)
const parseSection = (raw: string | null): SectionState | undefined => {
  if (raw === null) return undefined
  const p = raw.split('_')
  if (p.length !== 11) return undefined
  const active = strictBool(p[0]), box = strictBool(p[1])
  if (active === undefined || box === undefined) return undefined
  const axis = (i: number): SectionRange | undefined => {
    const on = strictBool(p[i]), min = strictNum(p[i + 1], 0, 1), max = strictNum(p[i + 2], 0, 1)
    if (on === undefined || min === undefined || max === undefined) return undefined
    const rMin = round(min, 2), rMax = round(max, 2)
    return rMin <= rMax ? { on, min: rMin, max: rMax } : undefined
  }
  const x = axis(2), y = axis(5), z = axis(8)
  return x && y && z ? { active, box, x, y, z } : undefined
}

// Decode KETAT: nilai asing, rusak, atau di luar batas diabaikan (tidak pernah melempar).
// Kompatibel mundur dengan URL lama (?b=&floor=&lat=&lng=&z=).
export function decodeTwinView(search: string): Partial<TwinViewState> {
  const out: Partial<TwinViewState> = {}
  if (typeof search !== 'string' || !search) return out
  let q: URLSearchParams
  try {
    const idx = search.indexOf('?')
    q = new URLSearchParams(idx >= 0 ? search.slice(idx + 1) : search)
  } catch {
    return out
  }

  const bid = safeId(q.get('b'))
  if (bid) out.bid = bid

  const rawFloor = q.get('floor')
  if (rawFloor !== null && /^\d+$/.test(rawFloor)) {
    const lv = Number(rawFloor)
    if (Number.isInteger(lv) && lv >= 0 && lv <= VIEW_LEVEL_MAX) out.level = lv
  }

  const is3d = strictBool(q.get('3d'))
  if (is3d !== undefined) out.is3d = is3d

  const rawMode = q.get('m')
  if (rawMode !== null && (TWIN_VIEW_MODES as readonly string[]).includes(rawMode)) out.mode = rawMode as TwinViewMode

  const ex = strictNum(q.get('ex'), 0, EXPLODE_MAX)
  if (ex !== undefined) out.explode = round(ex, 2)

  const cov = strictBool(q.get('cov'))
  if (cov !== undefined) out.showCoverage = cov

  const lnk = strictBool(q.get('lnk'))
  if (lnk !== undefined) out.showLinks = lnk

  const rawTr = q.get('tr')
  if (rawTr !== null && rawTr.length >= 3 && (rawTr.startsWith('d:') || rawTr.startsWith('c:'))) {
    const tid = safeId(rawTr.slice(2))
    if (tid) out.traceSel = { kind: rawTr[0] === 'd' ? 'dev' : 'cable', id: tid }
  }

  const lat = strictNum(q.get('lat'), -90, 90)
  const lng = strictNum(q.get('lng'), -180, 180)
  if (lat !== undefined && lng !== undefined) out.center = [round(lng, 6), round(lat, 6)]

  const z = strictNum(q.get('z'), VIEW_ZOOM_MIN, VIEW_ZOOM_MAX)
  if (z !== undefined) out.zoom = round(z, 2)

  const p = strictNum(q.get('p'), 0, VIEW_PITCH_MAX)
  if (p !== undefined) out.pitch = round(p, 1)

  const br = strictNum(q.get('br'), -180, 180)
  if (br !== undefined) out.bearing = round(br, 1)

  const rawCm = q.get('cm')
  if (rawCm !== null && (TWIN_COLOR_MODES as readonly string[]).includes(rawCm)) out.colorMode = rawCm as ColorMode

  const sec = parseSection(q.get('sec'))
  if (sec !== undefined) out.section = sec

  return out
}

// Gabungkan query state tampilan ke query string halaman saat ini sambil mempertahankan parameter lain (mis. ?view=).
export function mergeTwinViewQuery(currentSearch: string, state: Partial<TwinViewState>): string {
  const params = new URLSearchParams(currentSearch)
  for (const k of TWIN_VIEW_QUERY_KEYS) params.delete(k)
  const next = new URLSearchParams(encodeTwinView(state))
  next.forEach((val, key) => params.set(key, val))
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}
