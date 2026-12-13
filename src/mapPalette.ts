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
  light: {
    ground: '#F3F4F7',
    groundRgb: [241, 240, 233],
    focusGround: '#FFFFFF',
    focusMask: '#EBEDF1',
    sig: {
      normal: '#3A3E48',
      unknown: '#7B7F89',
      maint: '#7A6A8C',
      warn: '#9A5F00',
      down: '#C2413A',
      select: '#2B4FD6',
    },
    surface: {
      bg: '#FFFFFF',
      surface: '#F0F1F2',
      surface2: '#E7E9EC',
      fg: '#191C24',
      muted: '#43474F',
      subtle: '#43474F',
      border: '#D2D4D9',
      borderStrong: '#666A75',
      ink: '#191C24',
      onInk: '#FFFFFF',
      surfaceWarn: '#F3EEE6',
      surfaceError: '#F7EBEA',
      accentFill: '#2B4FD6',
      errorFill: '#B3362F',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#F3F4F7',
      water: '#DCE3EA',
      park: '#E4E8DC',
      building: '#EBEDF1',
      buildingOutline: '#CFCDC2',
      roadMinor: '#FFFFFF',
      roadMinorCasing: '#CFCDC2',
      roadMajor: '#FFFFFF',
      roadMajorCasing: '#BDBBAF',
      label: '#5A5E68',
      rasterOpacity: 0.28,
    },
    bld: {
      fill: '#FFFFFF',
      fillWarn: '#F6EAD0',
      fillDown: '#F6E1DC',
      fillUnknown: '#F3F4F7',
      outline: '#3A3E48',
      outlineWarn: '#9A5F00',
      outlineDown: '#C2413A',
      outlineUnknown: '#7B7F89',
    },
    b3d: { mass: '#E4E7EE', massSel: '#CFD8F2', slab: '#D2D8E6', wall: '#707E9E', door: '#8C6A4A', roof: '#C2CADB', column: '#8B97B0', glass: '#7EA2D6', curSlab: '#C6D2F2', curWall: '#5870C8', ghostSlab: '#B5C2E2', ghostWall: '#7686AD', step: '#6B7898', edge: '#47536E', curEdge: '#2B4FD6', trace: '#2B4FD6', dim: '#B9BFCB', body: '#4A5368', light: { color: '#FFFFFF', intensity: 0.3, position: [1.5, 215, 45] } },
    floor: {
      fill: '#FFFFFF',
      outline: '#2B4FD6',
    },
    room: {
      roomFill: '#FFFFFF',
      roomLine: '#5A5E68',
      corridorFill: '#F5F6F8',
      corridorLine: '#7B7F89',
      stairFill: '#EBEDF1',
      stairLine: '#5A5E68',
      voidFill: '#191C24',
      voidBase: '#CFCDC2',
      voidHatch: '#7B7F89',
      belowFill: '#F5F6F8',
      door: '#5A5E68',
      text: '#191C24',
      halo: '#FFFFFF',
      lock: '#7B7F89',
    },
    grid: {
      minor: '#CFCDC2',
      major: '#7B7F89',
    },
    link: {
      utp: '#5A5E68',
      fiber: '#3A3E48',
      wireless: '#5A5E68',
      backbone: '#191C24',
      casing: '#FFFFFF',
      downCasing: '#F6E1DC',
      riserFill: '#FFFFFF',
    },
    rssi: ['#34C759', '#FFCC00', '#FF9500', '#FF3B30'],
    diff: {
      added: '#1F6F48',
      modified: '#9A5F00',
      removed: '#C2413A',
      addedFill: '#D4EFE0',
      modifiedFill: '#F6EAD0',
      removedFill: '#F6E1DC',
    },
    peer: ['#0E6251', '#48C9B0', '#B84A78', '#B8D8BA', '#5A4A8C', '#C08BD6', '#1F2A44', '#1E5E2E'],
  },
  dark: {
    ground: '#0D0F14',
    groundRgb: [13, 15, 20],
    focusGround: '#12141A',
    focusMask: '#191C24',
    sig: {
      normal: '#C9CCD4',
      unknown: '#6A6F7C',
      maint: '#B79AD0',
      warn: '#E3A04A',
      down: '#F27A72',
      select: '#8CA3F7',
    },
    surface: {
      bg: '#1A1B20',
      surface: '#24262B',
      surface2: '#303238',
      fg: '#EEF0F4',
      muted: '#9A9EA7',
      subtle: '#9A9EA7',
      border: '#3A3D45',
      borderStrong: '#777B85',
      ink: '#303238',
      onInk: '#EEF0F4',
      surfaceWarn: '#362C22',
      surfaceError: '#3A2A2C',
      accentFill: '#2B4FD6',
      errorFill: '#C2413A',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#0D0F14',
      water: '#101A24',
      park: '#12181A',
      building: '#1A1D25',
      buildingOutline: '#222631',
      roadMinor: '#1F232D',
      roadMinorCasing: '#07080B',
      roadMajor: '#262A34',
      roadMajorCasing: '#07080B',
      label: '#8A8F9C',
      rasterOpacity: 0.18,
    },
    bld: {
      fill: '#161922',
      fillWarn: '#2B2012',
      fillDown: '#3A1E22',
      fillUnknown: '#0D0F14',
      outline: '#8A8F9C',
      outlineWarn: '#E3A04A',
      outlineDown: '#F27A72',
      outlineUnknown: '#6A6F7C',
    },
    b3d: { mass: '#3A4256', massSel: '#34478C', slab: '#4C5670', wall: '#8B99BD', door: '#C99A6B', roof: '#3C455C', column: '#697694', glass: '#6B88BA', curSlab: '#4B63A6', curWall: '#9CB4FF', ghostSlab: '#6E7FA8', ghostWall: '#9AAAD0', step: '#92A0C4', edge: '#B4BED8', curEdge: '#8FA8FF', trace: '#8FA8FF', dim: '#454D60', body: '#C3CBDB', light: { color: '#FFFFFF', intensity: 0.4, position: [1.5, 215, 45] } },
    floor: {
      fill: '#161922',
      outline: '#8CA3F7',
    },
    room: {
      roomFill: '#1F232D',
      roomLine: '#6A6F7C',
      corridorFill: '#161922',
      corridorLine: '#454A57',
      stairFill: '#1F232D',
      stairLine: '#8A8F9C',
      voidFill: '#07080B',
      voidBase: '#0D0F14',
      voidHatch: '#363A46',
      belowFill: '#161922',
      door: '#8A8F9C',
      text: '#EEF0F4',
      halo: '#0D0F14',
      lock: '#6A6F7C',
    },
    grid: {
      minor: '#1F232D',
      major: '#363A46',
    },
    link: {
      utp: '#8A8F9C',
      fiber: '#C9CCD4',
      wireless: '#8A8F9C',
      backbone: '#EEF0F4',
      casing: '#0D0F14',
      downCasing: '#3A1E22',
      riserFill: '#161922',
    },
    rssi: ['#30D158', '#FFD60A', '#FF9F0A', '#FF453A'],
    diff: {
      added: '#5FC48A',
      modified: '#E3A04A',
      removed: '#F27A72',
      addedFill: '#15291F',
      modifiedFill: '#2B2012',
      removedFill: '#3A1E22',
    },
    peer: ['#0E6251', '#48C9B0', '#B84A78', '#B8D8BA', '#5A4A8C', '#C08BD6', '#1F2A44', '#1E5E2E'],
  },
}

// Nilai default pastel lama di DB (PLAN.md §5): dipetakan saat render sebagai "tanpa warna" -> isi netral.
/** Skala keparahan alarm/anomali; kontras >= 4,5:1 di permukaan tema (tests/severity.test.ts). */
export const SEV = {
  light: { critical: '#B3362F', high: '#A34700', medium: '#8A5300', low: '#2F6690', info: '#43474F' },
  dark: { critical: '#F5877B', high: '#F29B5C', medium: '#E3A04A', low: '#82B4E3', info: '#A3A7B2' },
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
