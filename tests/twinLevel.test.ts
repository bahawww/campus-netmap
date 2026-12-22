import type { DeviceTelemetryStatus } from '../src/telemetry'
import {
  CAMERA_GLIDE_MS, EMPTY_COUNT, INSPECTOR_PAD, NEIGHBOR_FADE, PIN_DIM, TONE_WORD,
  breadcrumb, buildingChipLabel, buildingCode, clientsTooltip, countStatus, escStep, floorLabel, floorWords,
  focusPadding, initialCameraFrom, offscreenForSelect, pinAlpha, pinCompact, searchEscAction, toneWords, worstTone,
} from '../src/twinLevel'

const S = (...s: DeviceTelemetryStatus[]) => s

describe('konstanta', () => {
  it('nilai transisi dan redup', () => {
    expect(CAMERA_GLIDE_MS).toBe(280)
    expect(NEIGHBOR_FADE).toBe(0.3)
    expect(PIN_DIM).toBe(0.4)
    expect(EMPTY_COUNT).toEqual({ total: 0, ok: 0, warn: 0, down: 0, offline: 0 })
  })
  it('TONE_WORD lengkap untuk semua tone', () => {
    expect(TONE_WORD).toEqual({ ok: 'Normal', warn: 'Peringatan', down: 'Mati', offline: 'Terputus', empty: 'Tanpa perangkat' })
  })
})

describe('countStatus', () => {
  it('kosong', () => expect(countStatus([])).toEqual(EMPTY_COUNT))
  it('campuran; none dihitung terputus', () => {
    expect(countStatus(S('up', 'warn', 'down', 'none', 'up', 'down'))).toEqual({ total: 6, ok: 2, warn: 1, down: 2, offline: 1 })
  })
  it('menerima iterable selain array', () => {
    expect(countStatus(new Set<DeviceTelemetryStatus>(['up', 'none'])).total).toBe(2)
  })
  it('tidak mengubah EMPTY_COUNT', () => {
    countStatus(S('up'))
    expect(EMPTY_COUNT.total).toBe(0)
  })
})

describe('worstTone', () => {
  it('kosong', () => expect(worstTone(EMPTY_COUNT)).toBe('empty'))
  it('mati menang', () => expect(worstTone(countStatus(S('up', 'warn', 'down', 'none')))).toBe('down'))
  it('peringatan di atas terputus', () => expect(worstTone(countStatus(S('warn', 'none')))).toBe('warn'))
  it('semua terputus', () => expect(worstTone(countStatus(S('none', 'none')))).toBe('offline'))
  it('sebagian terputus tetap ok', () => expect(worstTone(countStatus(S('none', 'up')))).toBe('ok'))
  it('semua normal', () => expect(worstTone(countStatus(S('up', 'up')))).toBe('ok'))
})

describe('toneWords dan buildingChipLabel', () => {
  it('mati', () => {
    const c = countStatus(S('down', 'warn', 'up'))
    expect(toneWords(c)).toEqual({ text: '1 mati', tone: 'down' })
    expect(buildingChipLabel('SB', c)).toBe('SB, 1 mati')
  })
  it('peringatan', () => {
    const c = countStatus(S('warn', 'warn', 'up'))
    expect(toneWords(c)).toEqual({ text: '2 peringatan', tone: 'warn' })
    expect(buildingChipLabel('LTT', c)).toBe('LTT, 2 peringatan')
  })
  it('semua terputus', () => {
    const c = countStatus(S('none', 'none', 'none'))
    expect(toneWords(c)).toEqual({ text: '3 terputus', tone: 'offline' })
    expect(buildingChipLabel('GKT', c)).toBe('GKT, 3 terputus')
  })
  it('kosong', () => {
    expect(toneWords(EMPTY_COUNT)).toEqual({ text: '', tone: 'empty' })
    expect(buildingChipLabel('SB', EMPTY_COUNT)).toBe('SB, tanpa perangkat')
  })
  it('normal menampilkan jumlah perangkat', () => {
    const c = countStatus(S('up', 'up', 'none', 'up', 'up'))
    expect(toneWords(c)).toEqual({ text: '5', tone: 'ok' })
    expect(buildingChipLabel('GKS', c)).toBe('GKS, normal, 5 perangkat')
  })
})

describe('floorWords', () => {
  const d = (name: string, status: DeviceTelemetryStatus, type = 'ap') => ({ name, type, status })
  it('tanpa perangkat', () => expect(floorWords([])).toEqual({ text: 'Tanpa perangkat', tone: 'empty' }))
  it('satu mati disebut namanya', () => expect(floorWords([d('Switch 3', 'down', 'switch'), d('AP 1', 'warn')])).toEqual({ text: 'Switch 3 mati', tone: 'down' }))
  it('banyak mati', () => expect(floorWords([d('A', 'down'), d('B', 'down')])).toEqual({ text: '2 perangkat mati', tone: 'down' }))
  it('satu peringatan', () => expect(floorWords([d('AP 2', 'warn'), d('AP 3', 'none')])).toEqual({ text: 'AP 2 peringatan', tone: 'warn' }))
  it('banyak peringatan', () => expect(floorWords([d('A', 'warn'), d('B', 'warn')])).toEqual({ text: '2 peringatan', tone: 'warn' }))
  it('semua terputus AP', () => expect(floorWords([d('A', 'none'), d('B', 'up')])).toEqual({ text: '1 AP terputus', tone: 'offline' }))
  it('terputus campur jenis', () => expect(floorWords([d('A', 'none'), d('S', 'none', 'switch')])).toEqual({ text: '2 terputus', tone: 'offline' }))
  it('normal', () => expect(floorWords([d('A', 'up')])).toEqual({ text: 'Normal', tone: 'ok' }))
})

describe('breadcrumb dan floorLabel', () => {
  it('hanya kampus', () => expect(breadcrumb('Polines', null, null)).toEqual([{ label: 'Kampus Polines', target: 'kampus', current: true }]))
  it('kampus dan gedung', () => {
    const c = breadcrumb('Polines', { code: 'LTT' }, null)
    expect(c.map((x) => x.label)).toEqual(['Kampus Polines', 'LTT'])
    expect(c.map((x) => x.current)).toEqual([false, true])
  })
  it('tiga level', () => {
    const c = breadcrumb('Polines', { code: 'LTT' }, 'Lantai 1')
    expect(c).toEqual([
      { label: 'Kampus Polines', target: 'kampus', current: false },
      { label: 'LTT', target: 'gedung', current: false },
      { label: 'Lantai 1', target: 'lantai', current: true },
    ])
  })
  it('lantai tanpa gedung diabaikan; nama kampus kosong dipangkas', () => {
    expect(breadcrumb('', null, 'Lantai 1')).toEqual([{ label: 'Kampus', target: 'kampus', current: true }])
  })
  it('floorLabel', () => {
    expect(floorLabel(0)).toBe('Lantai 1')
    expect(floorLabel(4)).toBe('Lantai 5')
  })
})

describe('escStep', () => {
  it('urutan: deselect > kampus > closeCard', () => {
    expect(escStep({ selectedId: 'ap1', campusSel: 'b1', buildingId: 'b1' })).toBe('deselect')
    expect(escStep({ selectedId: 'ap1', campusSel: null, buildingId: '' })).toBe('deselect')
    expect(escStep({ selectedId: null, campusSel: 'b1', buildingId: 'b1' })).toBe('kampus')
    expect(escStep({ selectedId: null, campusSel: null, buildingId: 'b1' })).toBe('kampus')
    expect(escStep({ selectedId: null, campusSel: 'b1', buildingId: '' })).toBe('closeCard')
  })
  it('tidak ada yang dilepas', () => expect(escStep({ selectedId: null, campusSel: null, buildingId: '' })).toBeNull())
})

describe('pinAlpha', () => {
  it('tanpa seleksi semua penuh', () => {
    for (const s of S('up', 'warn', 'down', 'none')) expect(pinAlpha('a', null, s)).toBe(1)
  })
  it('pin terpilih penuh', () => expect(pinAlpha('a', 'a', 'up')).toBe(1))
  it('pin lain normal diredupkan', () => expect(pinAlpha('b', 'a', 'up')).toBe(PIN_DIM))
  it('pin bermasalah tetap penuh', () => {
    expect(pinAlpha('b', 'a', 'warn')).toBe(1)
    expect(pinAlpha('b', 'a', 'down')).toBe(1)
    expect(pinAlpha('b', 'a', 'none')).toBe(1)
  })
})

describe('pinCompact', () => {
  it('hanya HP, AP normal, tidak terpilih, tidak dibuka', () => {
    expect(pinCompact(true, 'up', false, false)).toBe(true)
    expect(pinCompact(false, 'up', false, false)).toBe(false)
    expect(pinCompact(true, 'warn', false, false)).toBe(false)
    expect(pinCompact(true, 'down', false, false)).toBe(false)
    expect(pinCompact(true, 'none', false, false)).toBe(false)
    expect(pinCompact(true, 'up', true, false)).toBe(false)
    expect(pinCompact(true, 'up', false, true)).toBe(false)
  })
})

describe('clientsTooltip', () => {
  it('lengkap', () => expect(clientsTooltip(33, 86)).toBe('33 klien, beban 86%'))
  it('tanpa data', () => {
    expect(clientsTooltip(null, null)).toBe('')
    expect(clientsTooltip(undefined, undefined)).toBe('')
    expect(clientsTooltip(Number.NaN, Number.POSITIVE_INFINITY)).toBe('')
  })
  it('salah satu saja', () => {
    expect(clientsTooltip(12, null)).toBe('12 klien')
    expect(clientsTooltip(null, 40)).toBe('beban 40%')
    expect(clientsTooltip(0, undefined)).toBe('0 klien')
  })
  it('pembulatan dan batas', () => {
    expect(clientsTooltip(4.6, 33.4)).toBe('5 klien, beban 33%')
    expect(clientsTooltip(-3, -10)).toBe('0 klien, beban 0%')
    expect(clientsTooltip(7, 140)).toBe('7 klien, beban 100%')
    expect(clientsTooltip(2.5, 99.5)).toBe('3 klien, beban 100%')
  })
})

describe('buildingCode', () => {
  it('kode di token pertama', () => {
    expect(buildingCode('LTT Gedung Laboratorium')).toBe('LTT')
    expect(buildingCode('  SB  ')).toBe('SB')
    expect(buildingCode('GKT2 Kuliah')).toBe('GKT2')
  })
  it('nama tanpa kode dikembalikan utuh (dipangkas)', () => {
    expect(buildingCode(' Gedung Kuliah Terpadu ')).toBe('Gedung Kuliah Terpadu')
    expect(buildingCode('ABCDEFG Panjang')).toBe('ABCDEFG Panjang')
    expect(buildingCode('')).toBe('')
  })
})

describe('searchEscAction (Esc di kotak cari)', () => {
  it('perangkat terpilih: satu Esc melepasnya, walau kotak berisi teks', () => {
    expect(searchEscAction({ selectedId: 'ap-1', query: '' })).toBe('deselect')
    expect(searchEscAction({ selectedId: 'ap-1', query: 'ap' })).toBe('deselect')
  })
  it('tanpa pilihan: hapus teks dulu, lalu lepas fokus', () => {
    expect(searchEscAction({ selectedId: null, query: 'ap' })).toBe('clear')
    expect(searchEscAction({ selectedId: null, query: '' })).toBe('blur')
  })
  it('urutan dengan escStep: lepas perangkat, lalu keluar gedung', () => {
    const st = { selectedId: 'ap-1' as string | null, campusSel: null, buildingId: 'gedung-a' }
    expect(searchEscAction({ selectedId: st.selectedId, query: '' })).toBe('deselect')
    expect(escStep(st)).toBe('deselect')
    expect(escStep({ ...st, selectedId: null })).toBe('kampus')
  })
})

describe('initialCameraFrom (URL ?b= tanpa kamera)', () => {
  const blds = [{ id: 'gedung-a', center: [110.43, -7.05] as [number, number], zoom: 19.2 }]
  it('b= tanpa lat/lng: bingkai gedung seperti Masuk gedung', () => {
    expect(initialCameraFrom({ bid: 'gedung-a' }, blds)).toEqual({ center: [110.43, -7.05], zoom: 19.2, pitch: undefined, bearing: undefined })
  })
  it('z eksplisit tanpa lat/lng tetap dihormati, pusat dari gedung', () => {
    expect(initialCameraFrom({ bid: 'gedung-a', zoom: 18 }, blds)?.zoom).toBe(18)
  })
  it('lat/lng eksplisit tidak disentuh', () => {
    expect(initialCameraFrom({ bid: 'gedung-a', center: [1, 2], zoom: 16 }, blds)).toEqual({ center: [1, 2], zoom: 16, pitch: undefined, bearing: undefined })
  })
  it('tanpa gedung, gedung tak dikenal, atau data belum ada: tanpa kamera (2D kampus tetap default)', () => {
    expect(initialCameraFrom({}, blds)).toBeUndefined()
    expect(initialCameraFrom({ bid: 'zzz' }, blds)).toBeUndefined()
    expect(initialCameraFrom({ bid: 'gedung-a' }, undefined)).toBeUndefined()
  })
})

describe('focusPadding (regresi: pin AP terpilih tertutup kartu detail)', () => {
  it('desktop: padding kanan minimal selebar inspektor walau padding sekarang hanya rail', () => {
    expect(focusPadding({ phone: false, editing: false, padLeft: 0, padRight: 68 })).toEqual({ left: 0, top: 0, right: INSPECTOR_PAD, bottom: 0 })
    expect(focusPadding({ phone: false, editing: false, padLeft: 300, padRight: 500 })!.right).toBe(500)
    expect(focusPadding({ phone: false, editing: false, padLeft: 300, padRight: 68 })!.left).toBe(300)
  })
  it('ponsel dan mode edit: tanpa padding khusus', () => {
    expect(focusPadding({ phone: true, editing: false, padLeft: 0, padRight: 0 })).toBeUndefined()
    expect(focusPadding({ phone: false, editing: true, padLeft: 0, padRight: 416 })).toBeUndefined()
  })
})

describe('offscreenForSelect (regresi: pin AP terpilih dari daftar tertutup kartu detail di 3D)', () => {
  const base = { w: 912, h: 700, padLeft: 0, padRight: 416, margin: 40 }
  it('x di bawah kartu kanan = di luar area terlihat', () => {
    expect(offscreenForSelect({ ...base, x: 300, y: 300 })).toBe(false)
    expect(offscreenForSelect({ ...base, x: 300, y: 300, xOnly: true })).toBe(false)
    expect(offscreenForSelect({ ...base, x: 538, y: 300, xOnly: true }), 'x 538 > 912-416-40').toBe(true)
    expect(offscreenForSelect({ ...base, x: 700, y: 300, xOnly: true })).toBe(true)
    expect(offscreenForSelect({ ...base, x: 20, y: 300, padLeft: 0 })).toBe(true)
  })
  it('3D (xOnly) mengabaikan y karena tinggi lantai tidak ikut proyeksi; 2D memeriksa y', () => {
    expect(offscreenForSelect({ ...base, x: 300, y: -50, xOnly: true })).toBe(false)
    expect(offscreenForSelect({ ...base, x: 300, y: -50 })).toBe(true)
    expect(offscreenForSelect({ ...base, x: 300, y: 690 })).toBe(true)
  })
})
