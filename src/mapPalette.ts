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
  // Ramp satu hue petrol untuk coverage RSSI: [>= -50, >= -60, >= -70, >= -75, < -75]
  rssi: readonly [string, string, string, string, string]
  // 8 warna kolaborator: hue berbeda tanpa ungu/indigo dan tanpa tabrakan merah/amber/petrol
  peer: readonly string[]
}

export const MAP: Record<'light' | 'dark', MapPalette> = {
  light: {
    ground: '#ECEAE3',
    groundRgb: [236, 234, 227],
    focusGround: '#F7F6F2',
    focusMask: '#E4E1D8',
    sig: {
      normal: '#3E423D',
      unknown: '#7A7E76',
      maint: '#56657A',
      warn: '#A66800',
      down: '#C42B33',
      select: '#0D5C75',
    },
    surface: {
      bg: '#F7F6F2',
      surface: '#EFEDE6',
      surface2: '#E4E1D8',
      fg: '#181A18',
      muted: '#4F534D',
      subtle: '#5E625B',
      border: '#D6D2C7',
      borderStrong: '#8A8679',
      ink: '#181A18',
      onInk: '#F7F6F2',
      surfaceWarn: '#F1E8D8',
      surfaceError: '#F4E3E0',
      accentFill: '#0D5C75',
      errorFill: '#B4232C',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#ECEAE3',
      water: '#DCE3E5',
      park: '#E2E6DC',
      building: '#E3E0D7',
      buildingOutline: '#D2CEC3',
      roadMinor: '#F5F3EE',
      roadMinorCasing: '#D6D2C7',
      roadMajor: '#FAF9F5',
      roadMajorCasing: '#C7C2B6',
      label: '#5E625B',
      rasterOpacity: 0.28,
    },
    bld: {
      fill: '#F7F6F2',
      fillWarn: '#F1E8D8',
      fillDown: '#F4E3E0',
      fillUnknown: '#ECEAE3',
      outline: '#3E423D',
      outlineWarn: '#A66800',
      outlineDown: '#C42B33',
      outlineUnknown: '#7A7E76',
    },
    floor: {
      fill: '#FFFFFF',
      outline: '#0D5C75',
    },
    room: {
      roomFill: '#FFFFFF',
      roomLine: '#5E625B',
      corridorFill: '#EFEDE6',
      corridorLine: '#858980',
      stairFill: '#E4E1D8',
      stairLine: '#5E625B',
      voidFill: '#181A18',
      voidBase: '#D6D2C7',
      voidHatch: '#858980',
      belowFill: '#EFEDE6',
      door: '#5E625B',
      text: '#181A18',
      halo: '#F7F6F2',
      lock: '#858980',
    },
    grid: {
      minor: '#D6D2C7',
      major: '#8A8679',
    },
    link: {
      utp: '#5E625B',
      fiber: '#3E423D',
      wireless: '#5E625B',
      backbone: '#181A18',
      casing: '#F7F6F2',
      downCasing: '#F4E3E0',
      riserFill: '#F7F6F2',
    },
    rssi: ['#0D5C75', '#2D7D96', '#6AA5B8', '#AECED8', '#D6D2C7'],
    peer: ['#163A5F', '#2471A3', '#7FB3D5', '#0E6251', '#48C9B0', '#275317', '#B84A78', '#B8D8BA'],
  },
  dark: {
    ground: '#141715',
    groundRgb: [20, 23, 21],
    focusGround: '#111312',
    focusMask: '#181B19',
    sig: {
      normal: '#C5C9C1',
      unknown: '#6E7269',
      maint: '#8C9BB0',
      warn: '#E4AA45',
      down: '#FF6E66',
      select: '#5BB8D4',
    },
    surface: {
      bg: '#111312',
      surface: '#181B19',
      surface2: '#222623',
      fg: '#ECEDE8',
      muted: '#A7ABA3',
      subtle: '#8C9088',
      border: '#2C302C',
      borderStrong: '#6A6E66',
      ink: '#262A27',
      onInk: '#ECEDE8',
      surfaceWarn: '#2E2615',
      surfaceError: '#34201E',
      accentFill: '#1D6A82',
      errorFill: '#B5373D',
      onFill: '#FFFFFF',
    },
    basemap: {
      land: '#141715',
      water: '#161E20',
      park: '#171E19',
      building: '#1B1F1C',
      buildingOutline: '#292E2A',
      roadMinor: '#222623',
      roadMinorCasing: '#111312',
      roadMajor: '#2C312D',
      roadMajorCasing: '#111312',
      label: '#8C9088',
      rasterOpacity: 0.18,
    },
    bld: {
      fill: '#1A1D1B',
      fillWarn: '#2E2615',
      fillDown: '#34201E',
      fillUnknown: '#141715',
      outline: '#8C9088',
      outlineWarn: '#E4AA45',
      outlineDown: '#FF6E66',
      outlineUnknown: '#6E7269',
    },
    floor: {
      fill: '#181B19',
      outline: '#5BB8D4',
    },
    room: {
      roomFill: '#1E221F',
      roomLine: '#6E7269',
      corridorFill: '#181B19',
      corridorLine: '#4F534D',
      stairFill: '#222623',
      stairLine: '#8C9088',
      voidFill: '#000000',
      voidBase: '#111312',
      voidHatch: '#3E423D',
      belowFill: '#181B19',
      door: '#8C9088',
      text: '#ECEDE8',
      halo: '#111312',
      lock: '#6B6F68',
    },
    grid: {
      minor: '#222623',
      major: '#3A3E39',
    },
    link: {
      utp: '#8C9088',
      fiber: '#C5C9C1',
      wireless: '#8C9088',
      backbone: '#ECEDE8',
      casing: '#141715',
      downCasing: '#34201E',
      riserFill: '#181B19',
    },
    rssi: ['#5BB8D4', '#3E96B2', '#266C84', '#184554', '#222623'],
    peer: ['#163A5F', '#2471A3', '#7FB3D5', '#0E6251', '#48C9B0', '#275317', '#B84A78', '#B8D8BA'],
  },
}

// Nilai default pastel lama di DB (PLAN.md §5): dipetakan saat render sebagai "tanpa warna" -> isi netral.
const LEGACY_DEF = new Set(['#adb5bd', '#ffec99', '#a5d8ff', '#f1f3f5', '#ffd8a8', '#d0bfff'])

export const resolveStoredColor = (c: string | null | undefined): string | null =>
  c && !LEGACY_DEF.has(c.toLowerCase()) ? c : null
