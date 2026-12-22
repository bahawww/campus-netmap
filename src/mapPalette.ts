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
  b3d: { mass: string; massSel: string; slab: string; wall: string; wallTop: string; door: string; roof: string; column: string; glass: string; curSlab: string; curWall: string; ghostSlab: string; ghostWall: string; step: string; edge: string; curEdge: string; trace: string; dim: string; body: string; light: { color: string; intensity: number; position: [number, number, number] } }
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
  // Peta dasar netral token B: daratan abu #F5F5F5 (= muted), jalan putih bertepi garis, dinding luar tinta, sekat abu, air biru redup.
  light: {
    ground: '#F5F5F5',
    groundRgb: [245, 245, 245],
    focusGround: '#FFFFFF',
    focusMask: '#EBEBEB',
    sig: {
      normal: '#525252',
      unknown: '#737373',
      maint: '#5B6B7A',
      warn: '#C77700',
      down: '#D70015',
      select: '#171717',
    },
    surface: {
      bg: '#FFFFFF',
      surface: '#FFFFFF',
      surface2: '#F5F5F5',
      fg: '#0A0A0A',
      muted: '#5C5C5C',
      subtle: '#6E6E6E',
      border: '#E5E5E5',
      borderStrong: '#6E6E6E',
      ink: '#171717',
      onInk: '#FFFFFF',
      surfaceWarn: '#FDF4E6',
      surfaceError: '#FDEEF0',
      accentFill: '#171717',
      errorFill: '#C81E2B',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#F5F5F5',
      water: '#D3DEE8',
      park: '#E6EBE4',
      building: '#EBEBEB',
      buildingOutline: '#D4D4D4',
      roadMinor: '#FFFFFF',
      roadMinorCasing: '#E5E5E5',
      roadMajor: '#FFFFFF',
      roadMajorCasing: '#D4D4D4',
      label: '#737373',
      rasterOpacity: 0.28,
    },
    bld: {
      fill: '#FFFFFF',
      fillWarn: '#F6E9DF',
      fillDown: '#FAE0E2',
      fillUnknown: '#F5F5F5',
      outline: '#525252',
      outlineWarn: '#B25000',
      outlineDown: '#D70015',
      outlineUnknown: '#8A8A8A',
    },
    b3d: { mass: '#E5E5EA', massSel: '#CCE0F5', slab: '#D8D8DE', wall: '#8E8E94', wallTop: '#737373', door: '#8C6A4A', roof: '#C7C7CD', column: '#98989E', glass: '#9CC3E6', curSlab: '#CCE0F5', curWall: '#0066CC', ghostSlab: '#C7CFDA', ghostWall: '#A0A8B4', step: '#7C7C82', edge: '#5A5A60', curEdge: '#0066CC', trace: '#0066CC', dim: '#C2C2C8', body: '#4A4A50', light: { color: '#FFFFFF', intensity: 0.3, position: [1.5, 215, 45] } },
    floor: {
      fill: '#FFFFFF',
      outline: '#0A0A0A',
    },
    room: {
      roomFill: '#FFFFFF',
      roomLine: '#737373',
      corridorFill: '#F5F5F5',
      corridorLine: '#A3A3A3',
      stairFill: '#FFFFFF',
      stairLine: '#737373',
      voidFill: '#0A0A0A',
      voidBase: '#D4D4D4',
      voidHatch: '#8A8A8A',
      belowFill: '#F5F5F5',
      door: '#737373',
      text: '#0A0A0A',
      halo: '#FFFFFF',
      lock: '#8A8A8A',
    },
    grid: {
      minor: '#E5E5E5',
      major: '#8A8A8A',
    },
    link: {
      utp: '#737373',
      fiber: '#525252',
      wireless: '#737373',
      backbone: '#0A0A0A',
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
    peer: ['#0E6251', '#48C9B0', '#1D4ED8', '#93C5FD', '#B8D8BA', '#1E293B', '#0284C7', '#0C4A6E'],
  },
  dark: {
    ground: '#171717',
    groundRgb: [23, 23, 23],
    focusGround: '#0A0A0A',
    focusMask: '#262626',
    sig: {
      normal: '#D4D4D4',
      unknown: '#808080', // jauh lebih gelap dari Normal (grafit terang): legenda dan titik peta tidak tertukar di tema gelap
      maint: '#8A9BAD',
      warn: '#FF9F0A',
      down: '#FF6961',
      select: '#E5E5E5',
    },
    surface: {
      bg: '#000000',
      surface: '#0A0A0A',
      surface2: '#171717',
      fg: '#FAFAFA',
      muted: '#A3A3A3',
      subtle: '#8A8A8A',
      border: '#262626',
      borderStrong: '#8A8A8A',
      ink: '#FAFAFA',
      onInk: '#0A0A0A',
      surfaceWarn: '#33240F',
      surfaceError: '#3A1A18',
      accentFill: '#E5E5E5',
      errorFill: '#FF6961',
      onFill: '#0A0A0A',
    },
    basemap: {
      land: '#171717',
      water: '#0F1A24',
      park: '#18201A',
      building: '#212121',
      buildingOutline: '#2E2E2E',
      roadMinor: '#222222',
      roadMinorCasing: '#0A0A0A',
      roadMajor: '#333333',
      roadMajorCasing: '#0A0A0A',
      label: '#8A8A8A',
      rasterOpacity: 0.18,
    },
    bld: {
      fill: '#0A0A0A',
      fillWarn: '#33240F',
      fillDown: '#3A1A18',
      fillUnknown: '#171717',
      outline: '#A3A3A3',
      outlineWarn: '#FF9F0A',
      outlineDown: '#FF453A',
      outlineUnknown: '#666666',
    },
    b3d: { mass: '#3A3A3E', massSel: '#123A66', slab: '#48484E', wall: '#8E8E96', wallTop: '#525252', door: '#C99A6B', roof: '#3A3A40', column: '#6E6E76', glass: '#5A8AB8', curSlab: '#16467A', curWall: '#64A8FF', ghostSlab: '#6E7684', ghostWall: '#9AA2AE', step: '#9A9AA2', edge: '#B8B8C0', curEdge: '#409CFF', trace: '#409CFF', dim: '#45454A', body: '#C7C7CE', light: { color: '#FFFFFF', intensity: 0.4, position: [1.5, 215, 45] } },
    floor: {
      fill: '#0A0A0A',
      outline: '#E5E5E5',
    },
    room: {
      roomFill: '#0A0A0A',
      roomLine: '#525252',
      corridorFill: '#171717',
      corridorLine: '#3A3A3A',
      stairFill: '#0A0A0A',
      stairLine: '#808080',
      voidFill: '#000000',
      voidBase: '#171717',
      voidHatch: '#3A3A3A',
      belowFill: '#171717',
      door: '#808080',
      text: '#FAFAFA',
      halo: '#0A0A0A',
      lock: '#666666',
    },
    grid: {
      minor: '#262626',
      major: '#3A3A3A',
    },
    link: {
      utp: '#A3A3A3',
      fiber: '#D4D4D4',
      wireless: '#A3A3A3',
      backbone: '#FAFAFA',
      casing: '#171717',
      downCasing: '#3A1A18',
      riserFill: '#0A0A0A',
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
    peer: ['#0E6251', '#48C9B0', '#1D4ED8', '#93C5FD', '#B8D8BA', '#1E293B', '#0284C7', '#0C4A6E'],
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
