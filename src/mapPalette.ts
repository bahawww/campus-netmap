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
  // 8 warna kolaborator: hue berbeda, jauh dari aksen biru, lime CTA, dan merah/oranye status
  peer: readonly string[]
}

export const MAP: Record<'light' | 'dark', MapPalette> = {
  light: {
    ground: '#EEF2F8',
    groundRgb: [238, 242, 248],
    focusGround: '#FFFFFF',
    focusMask: '#E8EFFA',
    sig: {
      normal: '#2E3A52',
      unknown: '#7A86A0',
      maint: '#8A5F86',
      warn: '#A66800',
      down: '#C42B3B',
      select: '#2558C8',
    },
    surface: {
      bg: '#FFFFFF',
      surface: '#F4F7FC',
      surface2: '#E8EFFA',
      fg: '#0B1324',
      muted: '#4B5875',
      subtle: '#56627D',
      border: '#DCE4F2',
      borderStrong: '#7783A0',
      ink: '#0B1324',
      onInk: '#F1F5FC',
      surfaceWarn: '#FBEEDA',
      surfaceError: '#FBE6E9',
      accentFill: '#2558C8',
      errorFill: '#B8283A',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#EEF2F8',
      water: '#D9E4F2',
      park: '#E3EAE6',
      building: '#E3E9F3',
      buildingOutline: '#CDD7E6',
      roadMinor: '#F7F9FD',
      roadMinorCasing: '#DCE4F2',
      roadMajor: '#FBFCFE',
      roadMajorCasing: '#C3CEDF',
      label: '#56627D',
      rasterOpacity: 0.28,
    },
    bld: {
      fill: '#FFFFFF',
      fillWarn: '#FBEEDA',
      fillDown: '#FBE6E9',
      fillUnknown: '#EEF2F8',
      outline: '#2E3A52',
      outlineWarn: '#A66800',
      outlineDown: '#C42B3B',
      outlineUnknown: '#7A86A0',
    },
    floor: {
      fill: '#FFFFFF',
      outline: '#2558C8',
    },
    room: {
      roomFill: '#FFFFFF',
      roomLine: '#56627D',
      corridorFill: '#F4F7FC',
      corridorLine: '#7A86A0',
      stairFill: '#E8EFFA',
      stairLine: '#56627D',
      voidFill: '#0B1324',
      voidBase: '#DCE4F2',
      voidHatch: '#7A86A0',
      belowFill: '#F4F7FC',
      door: '#56627D',
      text: '#0B1324',
      halo: '#FFFFFF',
      lock: '#7A86A0',
    },
    grid: {
      minor: '#DCE4F2',
      major: '#7783A0',
    },
    link: {
      utp: '#56627D',
      fiber: '#2E3A52',
      wireless: '#56627D',
      backbone: '#0B1324',
      casing: '#FFFFFF',
      downCasing: '#FBE6E9',
      riserFill: '#FFFFFF',
    },
    rssi: ['#2558C8', '#4C7AD6', '#86A6E6', '#BCD0F2', '#DCE4F2'],
    peer: ['#0E6251', '#48C9B0', '#B84A78', '#B8D8BA', '#5A4A8C', '#C08BD6', '#1F2A44', '#1E5E2E'],
  },
  dark: {
    ground: '#0B1322',
    groundRgb: [11, 19, 34],
    focusGround: '#070D19',
    focusMask: '#0F182B',
    sig: {
      normal: '#B4C2DD',
      unknown: '#5E6E90',
      maint: '#C08DBA',
      warn: '#F0913A',
      down: '#FF6B6B',
      select: '#6FA0FF',
    },
    surface: {
      bg: '#070D19',
      surface: '#0F182B',
      surface2: '#17243F',
      fg: '#F1F5FC',
      muted: '#95A5C6',
      subtle: '#8394B6',
      border: '#223254',
      borderStrong: '#5E6E90',
      ink: '#17243F',
      onInk: '#F1F5FC',
      surfaceWarn: '#2A1C10',
      surfaceError: '#2E1520',
      accentFill: '#3B6FE0',
      errorFill: '#B8283A',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#0B1322',
      water: '#0E1A2C',
      park: '#0F1C1E',
      building: '#142036',
      buildingOutline: '#24344F',
      roadMinor: '#17243F',
      roadMinorCasing: '#070D19',
      roadMajor: '#22304A',
      roadMajorCasing: '#070D19',
      label: '#8394B6',
      rasterOpacity: 0.18,
    },
    bld: {
      fill: '#111B2E',
      fillWarn: '#2A1C10',
      fillDown: '#2E1520',
      fillUnknown: '#0B1322',
      outline: '#8394B6',
      outlineWarn: '#F0913A',
      outlineDown: '#FF6B6B',
      outlineUnknown: '#5E6E90',
    },
    floor: {
      fill: '#0F182B',
      outline: '#6FA0FF',
    },
    room: {
      roomFill: '#15213A',
      roomLine: '#5E6E90',
      corridorFill: '#0F182B',
      corridorLine: '#3A4A68',
      stairFill: '#17243F',
      stairLine: '#8394B6',
      voidFill: '#040914',
      voidBase: '#070D19',
      voidHatch: '#2E3D5A',
      belowFill: '#0F182B',
      door: '#8394B6',
      text: '#F1F5FC',
      halo: '#070D19',
      lock: '#5E6E90',
    },
    grid: {
      minor: '#17243F',
      major: '#2E3D5A',
    },
    link: {
      utp: '#8394B6',
      fiber: '#B4C2DD',
      wireless: '#8394B6',
      backbone: '#F1F5FC',
      casing: '#0B1322',
      downCasing: '#2E1520',
      riserFill: '#0F182B',
    },
    rssi: ['#6FA0FF', '#4F80EB', '#3560C0', '#203E7E', '#17243F'],
    peer: ['#0E6251', '#48C9B0', '#B84A78', '#B8D8BA', '#5A4A8C', '#C08BD6', '#1F2A44', '#1E5E2E'],
  },
}

// Nilai default pastel lama di DB (PLAN.md §5): dipetakan saat render sebagai "tanpa warna" -> isi netral.
const LEGACY_DEF = new Set(['#adb5bd', '#ffec99', '#a5d8ff', '#f1f3f5', '#ffd8a8', '#d0bfff'])

export const resolveStoredColor = (c: string | null | undefined): string | null =>
  c && !LEGACY_DEF.has(c.toLowerCase()) ? c : null
