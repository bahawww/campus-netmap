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
  // Gedung 3D: pelat + dinding per lantai; lantai aktif aksen kobalt, lantai di atasnya "hantu" (samar), tepi pelat = bingkai tajam (edge) yang berganti warna status
  // trace = jejak jalur kabel, dim = penanda perangkat di luar jejak, stem = tiang penanda
  b3d: { slab: string; wall: string; roomWall: string; curSlab: string; curWall: string; ghostSlab: string; ghostWall: string; edge: string; curEdge: string; trace: string; dim: string; stem: string; light: { color: string; intensity: number; position: [number, number, number] } }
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
  // Ramp satu hue biru untuk coverage RSSI: [>= -50, >= -60, >= -70, >= -75, < -75]
  rssi: readonly [string, string, string, string, string]
  // 8 warna kolaborator: hue berbeda, jauh dari aksen biru dan merah/oranye status
  peer: readonly string[]
}

export const MAP: Record<'light' | 'dark', MapPalette> = {
  light: {
    ground: '#F2F2F5',
    groundRgb: [242, 242, 245],
    focusGround: '#FFFFFF',
    focusMask: '#E8E8ED',
    sig: {
      normal: '#3A3A3F',
      unknown: '#86868B',
      maint: '#8A6A8C',
      warn: '#A66800',
      down: '#C42B3B',
      select: '#0071E3',
    },
    surface: {
      bg: '#FFFFFF',
      surface: '#F5F5F7',
      surface2: '#E8E8ED',
      fg: '#1D1D1F',
      muted: '#5E5E63',
      subtle: '#636368',
      border: '#E5E5EA',
      borderStrong: '#86868B',
      ink: '#1D1D1F',
      onInk: '#F5F5F7',
      surfaceWarn: '#FBEEDA',
      surfaceError: '#FBE6E9',
      accentFill: '#0071E3',
      errorFill: '#B8283A',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#F2F2F5',
      water: '#DDE6EF',
      park: '#E5EBE3',
      building: '#E8E8ED',
      buildingOutline: '#D2D2D7',
      roadMinor: '#FAFAFC',
      roadMinorCasing: '#D2D2D7',
      roadMajor: '#FFFFFF',
      roadMajorCasing: '#C7C7CC',
      label: '#636368',
      rasterOpacity: 0.28,
    },
    bld: {
      fill: '#FFFFFF',
      fillWarn: '#FBEEDA',
      fillDown: '#FBE6E9',
      fillUnknown: '#F2F2F5',
      outline: '#3A3A3F',
      outlineWarn: '#A66800',
      outlineDown: '#C42B3B',
      outlineUnknown: '#86868B',
    },
    b3d: { slab: '#F4F2EB', wall: '#C4CBD8', roomWall: '#D3D8E2', curSlab: '#DCE4FB', curWall: '#7C94EA', ghostSlab: '#B8C4E8', ghostWall: '#9AA6C0', edge: '#AEB6C6', curEdge: '#2B4FD6', trace: '#2B4FD6', dim: '#B9BFCB', stem: '#5B6478', light: { color: '#FFFFFF', intensity: 0.3, position: [1.5, 215, 45] } },
    floor: {
      fill: '#FFFFFF',
      outline: '#0071E3',
    },
    room: {
      roomFill: '#FFFFFF',
      roomLine: '#636368',
      corridorFill: '#F5F5F7',
      corridorLine: '#86868B',
      stairFill: '#E8E8ED',
      stairLine: '#636368',
      voidFill: '#1D1D1F',
      voidBase: '#D2D2D7',
      voidHatch: '#86868B',
      belowFill: '#F5F5F7',
      door: '#636368',
      text: '#1D1D1F',
      halo: '#FFFFFF',
      lock: '#86868B',
    },
    grid: {
      minor: '#D2D2D7',
      major: '#86868B',
    },
    link: {
      utp: '#636368',
      fiber: '#3A3A3F',
      wireless: '#636368',
      backbone: '#1D1D1F',
      casing: '#FFFFFF',
      downCasing: '#FBE6E9',
      riserFill: '#FFFFFF',
    },
    rssi: ['#0071E3', '#3D8FE8', '#7FB4F0', '#BCD7F7', '#E8E8ED'],
    peer: ['#0E6251', '#48C9B0', '#B84A78', '#B8D8BA', '#5A4A8C', '#C08BD6', '#1F2A44', '#1E5E2E'],
  },
  dark: {
    ground: '#0A0A0C',
    groundRgb: [10, 10, 12],
    focusGround: '#141417',
    focusMask: '#1C1C20',
    sig: {
      normal: '#C7C7CC',
      unknown: '#6E6E73',
      maint: '#C08DBA',
      warn: '#F0913A',
      down: '#FF6B6B',
      select: '#2997FF',
    },
    surface: {
      bg: '#141417',
      surface: '#1C1C20',
      surface2: '#26262B',
      fg: '#F5F5F7',
      muted: '#A1A1A6',
      subtle: '#9E9EA4',
      border: '#2E2E33',
      borderStrong: '#6E6E73',
      ink: '#2C2C2E',
      onInk: '#F5F5F7',
      surfaceWarn: '#2A1C10',
      surfaceError: '#2E1520',
      accentFill: '#0071E3',
      errorFill: '#B8283A',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#0A0A0C',
      water: '#0F1820',
      park: '#111814',
      building: '#1A1A1C',
      buildingOutline: '#2C2C2E',
      roadMinor: '#1D1D1F',
      roadMinorCasing: '#050506',
      roadMajor: '#2A2A2D',
      roadMajorCasing: '#050506',
      label: '#8E8E93',
      rasterOpacity: 0.18,
    },
    bld: {
      fill: '#161618',
      fillWarn: '#2A1C10',
      fillDown: '#2E1520',
      fillUnknown: '#0A0A0C',
      outline: '#8E8E93',
      outlineWarn: '#F0913A',
      outlineDown: '#FF6B6B',
      outlineUnknown: '#6E6E73',
    },
    b3d: { slab: '#2B3142', wall: '#4B5670', roomWall: '#3D4760', curSlab: '#2A3F86', curWall: '#6D8BFF', ghostSlab: '#7C8DB8', ghostWall: '#8A97BA', edge: '#5C6783', curEdge: '#7F9BFF', trace: '#8FA8FF', dim: '#454D60', stem: '#A3ADC4', light: { color: '#FFFFFF', intensity: 0.4, position: [1.5, 215, 45] } },
    floor: {
      fill: '#161617',
      outline: '#2997FF',
    },
    room: {
      roomFill: '#1D1D1F',
      roomLine: '#6E6E73',
      corridorFill: '#161617',
      corridorLine: '#48484A',
      stairFill: '#1D1D1F',
      stairLine: '#8E8E93',
      voidFill: '#050506',
      voidBase: '#0A0A0C',
      voidHatch: '#3A3A3C',
      belowFill: '#161617',
      door: '#8E8E93',
      text: '#F5F5F7',
      halo: '#0A0A0C',
      lock: '#6E6E73',
    },
    grid: {
      minor: '#1D1D1F',
      major: '#3A3A3C',
    },
    link: {
      utp: '#8E8E93',
      fiber: '#C7C7CC',
      wireless: '#8E8E93',
      backbone: '#F5F5F7',
      casing: '#0A0A0C',
      downCasing: '#2E1520',
      riserFill: '#161617',
    },
    rssi: ['#2997FF', '#1F7AD6', '#1A5DA3', '#14406F', '#1D1D1F'],
    peer: ['#0E6251', '#48C9B0', '#B84A78', '#B8D8BA', '#5A4A8C', '#C08BD6', '#1F2A44', '#1E5E2E'],
  },
}

// Nilai default pastel lama di DB (PLAN.md §5): dipetakan saat render sebagai "tanpa warna" -> isi netral.
const LEGACY_DEF = new Set(['#adb5bd', '#ffec99', '#a5d8ff', '#f1f3f5', '#ffd8a8', '#d0bfff'])

export const resolveStoredColor = (c: string | null | undefined): string | null =>
  c && !LEGACY_DEF.has(c.toLowerCase()) ? c : null
