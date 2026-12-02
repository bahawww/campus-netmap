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
  b3d: { mass: string; massSel: string; slab: string; wall: string; curSlab: string; curWall: string; ghostSlab: string; ghostWall: string; edge: string; curEdge: string; trace: string; dim: string; stem: string; light: { color: string; intensity: number; position: [number, number, number] } }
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
    ground: '#F1F0E9',
    groundRgb: [241, 240, 233],
    focusGround: '#FBFAF6',
    focusMask: '#E1E0D7',
    sig: {
      normal: '#3A3E48',
      unknown: '#7B7F89',
      maint: '#7A6A8C',
      warn: '#9A5F00',
      down: '#C2413A',
      select: '#2B4FD6',
    },
    surface: {
      bg: '#FBFAF6',
      surface: '#ECEBE4',
      surface2: '#E1E0D7',
      fg: '#191C24',
      muted: '#50545E',
      subtle: '#5A5E68',
      border: '#DAD8CE',
      borderStrong: '#6F737D',
      ink: '#191C24',
      onInk: '#FBFAF6',
      surfaceWarn: '#F6EAD0',
      surfaceError: '#F6E1DC',
      accentFill: '#2B4FD6',
      errorFill: '#C2413A',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#F1F0E9',
      water: '#DCE3EA',
      park: '#E4E8DC',
      building: '#E1E0D7',
      buildingOutline: '#CFCDC2',
      roadMinor: '#FBFAF6',
      roadMinorCasing: '#CFCDC2',
      roadMajor: '#FBFAF6',
      roadMajorCasing: '#BDBBAF',
      label: '#5A5E68',
      rasterOpacity: 0.28,
    },
    bld: {
      fill: '#FBFAF6',
      fillWarn: '#F6EAD0',
      fillDown: '#F6E1DC',
      fillUnknown: '#F1F0E9',
      outline: '#3A3E48',
      outlineWarn: '#9A5F00',
      outlineDown: '#C2413A',
      outlineUnknown: '#7B7F89',
    },
    b3d: { mass: '#E4E7EE', massSel: '#CFD8F2', slab: '#F4F2EB', wall: '#C4CBD8', curSlab: '#DCE4FB', curWall: '#7C94EA', ghostSlab: '#B8C4E8', ghostWall: '#9AA6C0', edge: '#AEB6C6', curEdge: '#2B4FD6', trace: '#2B4FD6', dim: '#B9BFCB', stem: '#5B6478', light: { color: '#FFFFFF', intensity: 0.3, position: [1.5, 215, 45] } },
    floor: {
      fill: '#FBFAF6',
      outline: '#2B4FD6',
    },
    room: {
      roomFill: '#FBFAF6',
      roomLine: '#5A5E68',
      corridorFill: '#ECEBE4',
      corridorLine: '#7B7F89',
      stairFill: '#E1E0D7',
      stairLine: '#5A5E68',
      voidFill: '#191C24',
      voidBase: '#CFCDC2',
      voidHatch: '#7B7F89',
      belowFill: '#ECEBE4',
      door: '#5A5E68',
      text: '#191C24',
      halo: '#FBFAF6',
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
      casing: '#FBFAF6',
      downCasing: '#F6E1DC',
      riserFill: '#FBFAF6',
    },
    rssi: ['#2B4FD6', '#5A78E0', '#93A8EE', '#C9D3F6', '#E1E0D7'],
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
      bg: '#12141A',
      surface: '#191C24',
      surface2: '#222631',
      fg: '#ECEBE4',
      muted: '#A3A7B2',
      subtle: '#9B9FAA',
      border: '#2B2F3B',
      borderStrong: '#6A6F7C',
      ink: '#222631',
      onInk: '#ECEBE4',
      surfaceWarn: '#2B2012',
      surfaceError: '#3A1E22',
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
    b3d: { mass: '#3A4256', massSel: '#34478C', slab: '#2B3142', wall: '#4B5670', curSlab: '#2A3F86', curWall: '#6D8BFF', ghostSlab: '#7C8DB8', ghostWall: '#8A97BA', edge: '#5C6783', curEdge: '#7F9BFF', trace: '#8FA8FF', dim: '#454D60', stem: '#A3ADC4', light: { color: '#FFFFFF', intensity: 0.4, position: [1.5, 215, 45] } },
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
      text: '#ECEBE4',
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
      backbone: '#ECEBE4',
      casing: '#0D0F14',
      downCasing: '#3A1E22',
      riserFill: '#161922',
    },
    rssi: ['#8CA3F7', '#6F88EA', '#4D63BC', '#344581', '#1F232D'],
    peer: ['#0E6251', '#48C9B0', '#B84A78', '#B8D8BA', '#5A4A8C', '#C08BD6', '#1F2A44', '#1E5E2E'],
  },
}

// Nilai default pastel lama di DB (PLAN.md §5): dipetakan saat render sebagai "tanpa warna" -> isi netral.
const LEGACY_DEF = new Set(['#adb5bd', '#ffec99', '#a5d8ff', '#f1f3f5', '#ffd8a8', '#d0bfff'])

export const resolveStoredColor = (c: string | null | undefined): string | null =>
  c && !LEGACY_DEF.has(c.toLowerCase()) ? c : null
