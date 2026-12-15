// Sumber tunggal warna peta, topologi, penggaris, kolaborator, dan ekspor PDF (PLAN.md §3.2, §5).
// MapLibre & jsPDF tidak membaca CSS var; nilai ground dan sig.* diuji paritasnya terhadap tokens.css di tests/palette.test.ts.

export interface MapPalette {
  ground: string
  groundRgb: readonly [number, number, number]
  focusGround: string
  focusMask: string
  sig: {
    normal: string
    unknown: string
    maint: string
    warn: string
    down: string
    select: string
  }
  surface: {
    bg: string
    surface: string
    surface2: string
    fg: string
    muted: string
    subtle: string
    border: string
    borderStrong: string
    ink: string
    onInk: string
    surfaceWarn: string
    surfaceError: string
    accentFill: string
    errorFill: string
    onFill: string
  }
  basemap: {
    land: string
    water: string
    park: string
    building: string
    buildingOutline: string
    roadMinor: string
    roadMinorCasing: string
    roadMajor: string
    roadMajorCasing: string
    label: string
    rasterOpacity: number
  }
  bld: {
    fill: string
    fillWarn: string
    fillDown: string
    fillUnknown: string
    outline: string
    outlineWarn: string
    outlineDown: string
    outlineUnknown: string
  }
  // Gedung 3D kopong (three.js): pelat & dinding kaca tembus, tepi = garis tipis (edge) yang berganti warna status; lantai aktif kobalt, lantai di atasnya "hantu"
  // trace = jejak jalur kabel, dim = perangkat di luar jejak, body = badan perangkat netral (status lewat LED), step = anak tangga
  b3d: { mass: string; massSel: string; slab: string; wall: string; door: string; roof: string; column: string; glass: string; curSlab: string; curWall: string; ghostSlab: string; ghostWall: string; step: string; edge: string; curEdge: string; trace: string; dim: string; body: string; light: { color: string; intensity: number; position: [number, number, number] } }
  floor: {
    fill: string
    outline: string
  }
  room: {
    roomFill: string
    roomLine: string
    corridorFill: string
    corridorLine: string
    stairFill: string
    stairLine: string
    voidFill: string
    voidBase: string
    voidHatch: string
    belowFill: string
    door: string
    text: string
    halo: string
    lock: string
  }
  grid: {
    minor: string
    major: string
  }
  link: {
    utp: string
    fiber: string
    wireless: string
    backbone: string
    casing: string
    downCasing: string
    riserFill: string
  }
  // Coverage RSSI: [hijau >= -60, kuning >= -70, oranye >= -75, merah < -75]
  rssi: readonly [string, string, string, string]
  // Diff visual antar versi snapshot: tambah hijau, ubah kuning, hapus merah
  diff: {
    added: string
    modified: string
    removed: string
    addedFill: string
    modifiedFill: string
    removedFill: string
  }
  // 8 warna kolaborator: hue berbeda, jauh dari aksen biru dan merah/oranye status
  peer: readonly string[]
}

export const MAP: Record<'light' | 'dark', MapPalette> = {
  // Peta dasar netral ala Apple Maps: daratan abu terang, jalan putih bertepi abu lembut, air biru redup, gedung netral bergaris rambut.
  light: {
    ground: '#F2F2F4',
    groundRgb: [242, 242, 244],
    focusGround: '#FFFFFF',
    focusMask: '#EBEBEF',
    sig: {
      normal: '#48484C',
      unknown: '#86868B',
      maint: '#5B6B7A',
      warn: '#B25000',
      down: '#D70015',
      select: '#0066CC',
    },
    surface: {
      bg: '#F5F5F7',
      surface: '#FFFFFF',
      surface2: '#E8E8ED',
      fg: '#1D1D1F',
      muted: '#67676C',
      subtle: '#67676C',
      border: '#D2D2D7',
      borderStrong: '#86868B',
      ink: '#1D1D1F',
      onInk: '#FFFFFF',
      surfaceWarn: '#F6E9DF',
      surfaceError: '#FAE0E2',
      accentFill: '#0071E3',
      errorFill: '#D70015',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#F2F2F4',
      water: '#C9DDF0',
      park: '#E2EBDE',
      building: '#E6E6EA',
      buildingOutline: '#D1D1D6',
      roadMinor: '#FFFFFF',
      roadMinorCasing: '#DCDCE1',
      roadMajor: '#FFFFFF',
      roadMajorCasing: '#CDCDD3',
      label: '#6E6E73',
      rasterOpacity: 0.28,
    },
    bld: {
      fill: '#FFFFFF',
      fillWarn: '#F6E9DF',
      fillDown: '#FAE0E2',
      fillUnknown: '#F2F2F4',
      outline: '#48484C',
      outlineWarn: '#B25000',
      outlineDown: '#D70015',
      outlineUnknown: '#86868B',
    },
    b3d: { mass: '#E5E5EA', massSel: '#CCE0F5', slab: '#D8D8DE', wall: '#8E8E94', door: '#8C6A4A', roof: '#C7C7CD', column: '#98989E', glass: '#9CC3E6', curSlab: '#CCE0F5', curWall: '#0066CC', ghostSlab: '#C7CFDA', ghostWall: '#A0A8B4', step: '#7C7C82', edge: '#5A5A60', curEdge: '#0066CC', trace: '#0066CC', dim: '#C2C2C8', body: '#4A4A50', light: { color: '#FFFFFF', intensity: 0.3, position: [1.5, 215, 45] } },
    floor: {
      fill: '#FFFFFF',
      outline: '#0066CC',
    },
    room: {
      roomFill: '#FFFFFF',
      roomLine: '#6E6E73',
      corridorFill: '#F5F5F7',
      corridorLine: '#86868B',
      stairFill: '#EBEBEF',
      stairLine: '#6E6E73',
      voidFill: '#1D1D1F',
      voidBase: '#D1D1D6',
      voidHatch: '#86868B',
      belowFill: '#F5F5F7',
      door: '#6E6E73',
      text: '#1D1D1F',
      halo: '#FFFFFF',
      lock: '#86868B',
    },
    grid: {
      minor: '#DCDCE1',
      major: '#86868B',
    },
    link: {
      utp: '#6E6E73',
      fiber: '#48484C',
      wireless: '#6E6E73',
      backbone: '#1D1D1F',
      casing: '#FFFFFF',
      downCasing: '#FAE0E2',
      riserFill: '#FFFFFF',
    },
    rssi: ['#34C759', '#FFCC00', '#FF9500', '#FF3B30'],
    diff: {
      added: '#1F7A35',
      modified: '#B25000',
      removed: '#D70015',
      addedFill: '#E3F1E6',
      modifiedFill: '#F6E9DF',
      removedFill: '#FAE0E2',
    },
    peer: ['#0E6251', '#48C9B0', '#B84A78', '#B8D8BA', '#5A4A8C', '#C08BD6', '#1F2A44', '#1E5E2E'],
  },
  dark: {
    ground: '#1A1A1C',
    groundRgb: [26, 26, 28],
    focusGround: '#1C1C1E',
    focusMask: '#2C2C2E',
    sig: {
      normal: '#C7C7CC',
      unknown: '#6E6E73', // jauh lebih gelap dari Normal (grafit terang): legenda dan titik peta tidak tertukar di tema gelap
      maint: '#8A9BAD',
      warn: '#FF9F0A',
      down: '#FF453A',
      select: '#0A84FF',
    },
    surface: {
      bg: '#000000',
      surface: '#1C1C1E',
      surface2: '#2C2C2E',
      fg: '#F5F5F7',
      muted: '#A1A1A6',
      subtle: '#A1A1A6',
      border: '#38383A',
      borderStrong: '#8E8E93',
      ink: '#2C2C2E',
      onInk: '#F5F5F7',
      surfaceWarn: '#33240F',
      surfaceError: '#3A1A18',
      accentFill: '#0A84FF',
      errorFill: '#FF453A',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#1A1A1C',
      water: '#0E1A26',
      park: '#18201A',
      building: '#242427',
      buildingOutline: '#303034',
      roadMinor: '#2C2C2E',
      roadMinorCasing: '#141416',
      roadMajor: '#3A3A3C',
      roadMajorCasing: '#141416',
      label: '#8E8E93',
      rasterOpacity: 0.18,
    },
    bld: {
      fill: '#1C1C1E',
      fillWarn: '#33240F',
      fillDown: '#3A1A18',
      fillUnknown: '#1A1A1C',
      outline: '#8E8E93',
      outlineWarn: '#FF9F0A',
      outlineDown: '#FF453A',
      outlineUnknown: '#636366',
    },
    b3d: { mass: '#3A3A3E', massSel: '#123A66', slab: '#48484E', wall: '#8E8E96', door: '#C99A6B', roof: '#3A3A40', column: '#6E6E76', glass: '#5A8AB8', curSlab: '#16467A', curWall: '#64A8FF', ghostSlab: '#6E7684', ghostWall: '#9AA2AE', step: '#9A9AA2', edge: '#B8B8C0', curEdge: '#409CFF', trace: '#409CFF', dim: '#45454A', body: '#C7C7CE', light: { color: '#FFFFFF', intensity: 0.4, position: [1.5, 215, 45] } },
    floor: {
      fill: '#1C1C1E',
      outline: '#0A84FF',
    },
    room: {
      roomFill: '#2C2C2E',
      roomLine: '#636366',
      corridorFill: '#1C1C1E',
      corridorLine: '#48484C',
      stairFill: '#2C2C2E',
      stairLine: '#8E8E93',
      voidFill: '#000000',
      voidBase: '#1A1A1C',
      voidHatch: '#3A3A3C',
      belowFill: '#1C1C1E',
      door: '#8E8E93',
      text: '#F5F5F7',
      halo: '#1A1A1C',
      lock: '#636366',
    },
    grid: {
      minor: '#2C2C2E',
      major: '#3A3A3C',
    },
    link: {
      utp: '#8E8E93',
      fiber: '#C7C7CC',
      wireless: '#8E8E93',
      backbone: '#F5F5F7',
      casing: '#1A1A1C',
      downCasing: '#3A1A18',
      riserFill: '#1C1C1E',
    },
    rssi: ['#30D158', '#FFD60A', '#FF9F0A', '#FF453A'],
    diff: {
      added: '#30D158',
      modified: '#FF9F0A',
      removed: '#FF453A',
      addedFill: '#0F2A17',
      modifiedFill: '#33240F',
      removedFill: '#3A1A18',
    },
    peer: ['#0E6251', '#48C9B0', '#B84A78', '#B8D8BA', '#5A4A8C', '#C08BD6', '#1F2A44', '#1E5E2E'],
  },
}

// Nilai default pastel lama di DB (PLAN.md §5): dipetakan saat render sebagai "tanpa warna" -> isi netral.
/** Skala keparahan alarm/anomali; kontras >= 4,5:1 di permukaan tema (tests/severity.test.ts). */
export const SEV = {
  light: { critical: '#BF0012', high: '#B03000', medium: '#A84B00', low: '#2F6690', info: '#606065' },
  dark: { critical: '#FF6961', high: '#FF7A45', medium: '#FF9F0A', low: '#82B4E3', info: '#A1A1A6' },
} as const

/** Variabel CSS dari palet ini: satu-satunya jalur warna peta/sinyal ke CSS (light-dark mengikuti color-scheme tema). */
export function paletteCssVars(): Record<string, string> {
  const pair = (l: string, d: string) => `light-dark(${l}, ${d})`
  const out: Record<string, string> = { '--map-ground': pair(MAP.light.ground, MAP.dark.ground) }
  for (const k of ['normal', 'unknown', 'maint', 'warn', 'down', 'select'] as const) out[`--sig-${k}`] = pair(MAP.light.sig[k], MAP.dark.sig[k])
  for (const k of ['critical', 'high', 'medium', 'low', 'info'] as const) out[`--sev-${k}`] = pair(SEV.light[k], SEV.dark[k])
  return out
}

const LEGACY_DEF = new Set(['#adb5bd', '#ffec99', '#a5d8ff', '#f1f3f5', '#ffd8a8', '#d0bfff'])

export const resolveStoredColor = (c: string | null | undefined): string | null =>
  c && !LEGACY_DEF.has(c.toLowerCase()) ? c : null
