/** @jest-environment @happy-dom/jest-environment */
import {
  LABEL_MIN_ZOOM,
  LABEL_Z_OFFSET,
  ROOM_LABEL_MAX,
  ROOM_TEXT_MAX,
  ROOM_Z_OFFSET,
  buildLabels3d,
  buildRoomLabels3d,
  cardBox,
  labelBox,
  overlaps,
  isLabelVisible,
  labelPos3d,
  labelStyle3d,
  makePinEl,
  pinSize,
  PIN_DOT,
  PIN_STEM_OFF,
  type Label3d,
  type Pin3d,
  type Label3dSource,
  type RoomLabelSource,
} from '../src/components/labels3d'
import { EXPLODE_DEFAULT, FLOOR_H, deviceCube, explodeFactor, setFloorHeights } from '../src/links'
import { MAP } from '../src/mapPalette'
import { SLAB_H } from '../src/components/storeys3d'

const src = (
  name: string,
  building: string,
  level: number,
  pt: [number, number],
  status: 'up' | 'down' | 'none' = 'up',
): Label3dSource => ({ name, building, level, pt, status })

describe('label perangkat 3D', () => {
  beforeEach(() => {
    setFloorHeights([
      { id: 'A', floors: [{ level: 0, height: 4 }, { level: 1, height: 3.5 }, { level: 2 }] },
      { id: 'B', floors: [{ level: 0 }, { level: 1 }] },
    ])
  })

  it('menempatkan label tepat di atas puncak kubus perangkat', () => {
    const pt: [number, number] = [110.434, -7.052]
    const cube = deviceCube(pt, 'A', 1)!
    expect(labelPos3d(pt, 'A', 1)).toEqual([pt[0], pt[1], cube.top + LABEL_Z_OFFSET])
    // Gedung B memakai tinggi lantai bawaan FLOOR_H
    expect(labelPos3d(pt, 'B', 1)).toEqual([pt[0], pt[1], FLOOR_H * explodeFactor(EXPLODE_DEFAULT) + 4.1 + LABEL_Z_OFFSET])
  })

  it('melewati perangkat di lantai basement (level < 0)', () => {
    expect(labelPos3d([110.434, -7.052], 'A', -1)).toBeNull()
  })

  it('memakai warna mati dari palet untuk perangkat down dan warna teks utama untuk lainnya', () => {
    expect(labelStyle3d('up', MAP.light)).toEqual({ color: MAP.light.surface.fg, halo: MAP.light.room.halo })
    expect(labelStyle3d('none', MAP.light)).toEqual({ color: MAP.light.surface.fg, halo: MAP.light.room.halo })
    expect(labelStyle3d('down', MAP.light)).toEqual({ color: MAP.light.sig.down, halo: MAP.light.room.halo })
    expect(labelStyle3d('down', MAP.dark)).toEqual({ color: MAP.dark.sig.down, halo: MAP.dark.room.halo })
  })

  it('buildLabels3d menyusun label (perangkat mati dulu), melewati level negatif, dan meneruskan warna status', () => {
    const items: Label3dSource[] = [
      src('SW-Core', 'A', 0, [110.43, -7.05], 'up'),
      src('AP-201', 'A', 2, [110.431, -7.051], 'down'),
      src('SW-B1', 'A', -1, [110.432, -7.052], 'up'),
    ]
    const labels = buildLabels3d(items, MAP.light)
    expect(labels).toHaveLength(2)
    expect(labels[1]).toEqual({
      text: 'SW-Core',
      pos: [110.43, -7.05, 4.1 + LABEL_Z_OFFSET],
      z0: 0,
      off: 4.1 + LABEL_Z_OFFSET,
      color: MAP.light.surface.fg,
      halo: MAP.light.room.halo,
      rank: 2,
      room: false,
      dim: false,
    })
    expect(labels[0]).toEqual({
      text: 'AP-201',
      pos: [110.431, -7.051, 7.5 * explodeFactor(EXPLODE_DEFAULT) + 4.1 + LABEL_Z_OFFSET],
      z0: 7.5,
      off: 4.1 + LABEL_Z_OFFSET,
      color: MAP.light.sig.down,
      halo: MAP.light.room.halo,
      rank: 1,
      room: false,
      dim: false,
    })
  })

  it('mendukung status degradasi (warn), perangkat lantai lain samar (active: false), dan offset kustom', () => {
    const f = explodeFactor(EXPLODE_DEFAULT)
    const items: Label3dSource[] = [
      { ...src('SW-Warn', 'A', 1, [110.43, -7.05], 'up'), warn: true, active: false, off: 2.5 },
      { ...src('AP-Other', 'A', 0, [110.431, -7.05], 'up'), active: false },
      { ...src('AP-Act', 'A', 1, [110.432, -7.05], 'up'), active: true },
    ]
    const out = buildLabels3d(items, MAP.dark)
    expect(out.map((l) => l.text)).toEqual(['SW-Warn', 'AP-Act', 'AP-Other'])
    expect(out[0]).toMatchObject({ color: MAP.dark.sig.warn, rank: 1.5, dim: false, off: 2.5 })
    expect(out[0].pos[2]).toBeCloseTo(4 * f + 2.5, 8)
    expect(out[1]).toMatchObject({ rank: 2, dim: false })
    expect(out[2]).toMatchObject({ rank: 2.5, dim: true })
  })

  it('menyembunyikan label di bawah zoom ambang dan di luar viewport', () => {
    expect(isLabelVisible(LABEL_MIN_ZOOM - 0.1, 0, 0, 0)).toBe(false)
    expect(isLabelVisible(LABEL_MIN_ZOOM, 0, 0, 0)).toBe(true)
    expect(isLabelVisible(20, 1.1, -1.1, 0.5)).toBe(true)
    expect(isLabelVisible(20, 1.2, 0, 0)).toBe(false)
    expect(isLabelVisible(20, 0, -1.2, 0)).toBe(false)
    expect(isLabelVisible(20, 0, 0, 1.01)).toBe(false)
    expect(isLabelVisible(20, 0, 0, -1.01)).toBe(false)
  })
})

describe('tabrakan label 3D', () => {
  it('kotak bertumpuk terdeteksi, kotak terpisah tidak', () => {
    const a = labelBox(100, 100, 40)
    expect(overlaps(a, labelBox(120, 105, 40))).toBe(true)
    expect(overlaps(a, labelBox(100, 130, 40))).toBe(false)
    expect(overlaps(a, labelBox(160, 100, 40))).toBe(false)
  })
})

const sq = (x: number, y: number): [number, number][] => [[x, y], [x + 0.0002, y], [x + 0.0002, y + 0.0002], [x, y + 0.0002]]
const room = (text: string, level: number, active: boolean, x = 110.43, y = -7.05): RoomLabelSource => ({ text, ring: sq(x, y), building: 'A', level, active })

describe('label ruangan 3D', () => {
  beforeEach(() => {
    setFloorHeights([{ id: 'A', floors: [{ level: 0, height: 4 }, { level: 1, height: 3.5 }, { level: 2 }] }])
  })

  it('menaruh label di titik tengah ruangan, di atas pelat lantainya, dengan rumus z yang sama dengan lantai (z0·f + off)', () => {
    const [l] = buildRoomLabels3d([room('Lab', 2, true)], MAP.light)
    expect(l.z0).toBe(7.5)
    expect(l.off).toBe(ROOM_Z_OFFSET)
    expect(ROOM_Z_OFFSET).toBeGreaterThan(SLAB_H)
    expect(l.pos[0]).toBeCloseTo(110.4301, 6)
    expect(l.pos[1]).toBeCloseTo(-7.0499, 6)
    expect(l.pos[2]).toBeCloseTo(7.5 * explodeFactor(EXPLODE_DEFAULT) + ROOM_Z_OFFSET, 9)
    // tangga naik: label diangkat sebesar lift dan tetap ikut skala explode
    const [st] = buildRoomLabels3d([{ ...room('Tangga', 0, true), lift: 2 }], MAP.light)
    expect(st.z0).toBe(2)
    expect(st.pos[2]).toBeCloseTo(2 * explodeFactor(EXPLODE_DEFAULT) + ROOM_Z_OFFSET, 9)
  })

  it('gaya: warna muted palet, halo sama dengan perangkat, lantai bukan aktif samar', () => {
    const [a, b] = buildRoomLabels3d([room('Lab', 1, true), room('Lab 2', 2, false)], MAP.dark)
    expect(a).toMatchObject({ color: MAP.dark.surface.muted, halo: MAP.dark.room.halo, room: true, dim: false, rank: 3 })
    expect(b).toMatchObject({ dim: true, rank: 4 })
  })

  it('melewati basement dan ruangan tanpa teks, memotong teks panjang', () => {
    const long = 'x'.repeat(ROOM_TEXT_MAX + 10)
    const out = buildRoomLabels3d([room('B', -1, true), room('', 0, true), room(long, 0, true)], MAP.light)
    expect(out).toHaveLength(1)
    expect(out[0].text).toHaveLength(ROOM_TEXT_MAX)
    expect(out[0].text.endsWith('…')).toBe(true)
  })

  it('urutan prioritas: perangkat mati > perangkat lain > ruangan lantai aktif > ruangan lantai lain', () => {
    const devs = [src('SW-1', 'A', 0, [110.43, -7.05], 'up'), src('AP-1', 'A', 1, [110.431, -7.05], 'down'), src('SW-2', 'A', 1, [110.432, -7.05], 'none')]
    const rooms = [room('Lain', 2, false), room('Aktif', 1, true), room('Aktif 2', 1, true)]
    const out = buildLabels3d(devs, MAP.light, rooms)
    expect(out.map((l) => l.text)).toEqual(['AP-1', 'SW-1', 'SW-2', 'Aktif', 'Aktif 2', 'Lain'])
    expect(out.map((l) => l.rank)).toEqual([1, 2, 2, 3, 3, 4])
  })

  it('batas jumlah: label lantai aktif didahulukan, lantai lain dibuang lebih dulu', () => {
    const rooms = [...Array.from({ length: ROOM_LABEL_MAX }, (_, i) => room('L' + i, 2, false)), room('Aktif', 1, true)]
    const out = buildLabels3d([], MAP.light, rooms)
    expect(out).toHaveLength(ROOM_LABEL_MAX)
    expect(out[0].text).toBe('Aktif')
  })

  it('tanpa ruangan, hasil sama dengan sebelumnya (parameter opsional)', () => {
    expect(buildLabels3d([src('SW', 'A', 0, [110.43, -7.05])], MAP.light)).toHaveLength(1)
  })

  it('kartu hover (prioritas 0) menyingkirkan label di bawahnya, label jauh tetap', () => {
    const card = cardBox(300, 300)
    expect(overlaps(card, labelBox(300, 250, 60))).toBe(true)
    expect(overlaps(card, labelBox(300, 330, 60))).toBe(false) // di bawah titik jangkar, kartu ada di atasnya
    expect(overlaps(card, labelBox(600, 250, 60))).toBe(false)
  })
})

describe('pin AP 3D (Digital twin level Gedung)', () => {
  beforeEach(() => {
    setFloorHeights([{ id: 'A', floors: [{ level: 0, height: 4 }, { level: 1, height: 3.5 }] }])
  })
  const ap = (over: Partial<Label3dSource> = {}): Label3dSource => ({ id: 'ap6', name: 'AP 6', building: 'A', level: 0, pt: [110.43, -7.05], status: 'up', ...over })
  const one = (over: Partial<Label3dSource> = {}) => buildLabels3d([ap(over)], MAP.light)[0] as Label3d & { pin: Pin3d }

  it('tanpa medan pin, label tetap teks polos (tanpa pin)', () => {
    expect(one().pin).toBeUndefined()
  })

  it('medan pin diteruskan: status telemetri, klien, tooltip, alpha, batang', () => {
    const l = one({ telemetryStatus: 'warn', clients: 33.4, loadPct: 86.2, alpha: 0.4 })
    expect(l.pin).toEqual({ status: 'warn', clients: 33, tip: '33 klien, beban 86%', selected: false, alpha: 0.4, compact: false, stemOff: PIN_STEM_OFF })
    expect(one({ clients: null }).pin).toMatchObject({ status: 'up', clients: null, tip: '' })
    expect(one({ alpha: 7 }).pin.alpha).toBe(1)
  })

  it('pin terpilih: prioritas tabrakan tertinggi, tidak pernah ringkas', () => {
    const out = buildLabels3d([ap({ id: 'x', name: 'SW', status: 'down', alpha: 1 }), ap({ selected: true, compact: true })], MAP.light)
    expect(out[0].text).toBe('AP 6')
    expect(out[0].rank).toBe(0.5)
    expect(out[0].pin).toMatchObject({ selected: true, compact: false })
  })

  it('chip: titik status + nama + ikon orang + jumlah klien, tooltip dan aria tanpa titik tengah', () => {
    const el = makePinEl(one({ clients: 17, loadPct: 40 }))
    const chip = el.querySelector('[data-pin-chip]')!
    expect(chip.textContent).toContain('AP 6')
    expect(el.querySelector('[data-pin-clients]')!.textContent).toBe('17')
    expect(el.querySelector('[data-pin-person]')).not.toBeNull()
    expect(el.querySelector('[data-pin-dot]')!.className).toContain(PIN_DOT.up)
    expect(el.querySelector('[data-pin-tip]')!.textContent).toBe('17 klien, beban 40%')
    expect(chip.getAttribute('aria-label')).toBe('AP 6, Normal, 17 klien, beban 40%')
    expect(el.querySelector('[data-pin-stem]')).not.toBeNull()
    expect(el.textContent + chip.getAttribute('aria-label')).not.toMatch(/[·•]/)
  })

  it('tanpa data klien: tanpa ikon orang dan tanpa tooltip', () => {
    const el = makePinEl(one({ telemetryStatus: 'up' }))
    expect(el.querySelector('[data-pin-person]')).toBeNull()
    expect(el.querySelector('[data-pin-tip]')).toBeNull()
  })

  it('tanpa data (none) = cincin abu putus-putus, aria "Terputus"', () => {
    const el = makePinEl(one({ telemetryStatus: 'none' }))
    const dot = el.querySelector('[data-pin-dot]')!
    expect(dot.className).toContain('border-dashed')
    expect(dot.className).not.toMatch(/bg-status/)
    expect(el.querySelector('[data-pin-chip]')!.getAttribute('aria-label')).toBe('AP 6, Terputus')
    expect(el.dataset.pinStatus).toBe('none')
  })

  it('alpha diterapkan sebagai opacity; penuh = tanpa opacity', () => {
    expect(makePinEl(one({ alpha: 0.4 })).style.opacity).toBe('0.4')
    expect(makePinEl(one({ alpha: 1 })).style.opacity).toBe('')
  })

  it('terpilih: chip terisi warna aksen dengan teks kontras', () => {
    const chip = makePinEl(one({ selected: true })).querySelector('[data-pin-chip]')!
    expect(chip.className).toContain('bg-brand')
    expect(chip.className).toContain('text-on-action')
    expect(chip.hasAttribute('data-selected')).toBe(true)
  })

  it('ringkas (HP): titik tanpa teks; sudah diketuk = chip bernama', () => {
    const l = one({ compact: true, clients: 5 })
    const el = makePinEl(l)
    expect(el.querySelector('[data-pin-compact]')).not.toBeNull()
    expect(el.querySelector('[data-pin-chip]')).toBeNull()
    expect(el.textContent).toBe('')
    expect(el.querySelector('[data-pin-compact]')!.getAttribute('aria-label')).toBe('AP 6, Normal, 5 klien')
    expect(pinSize(l.text, l.pin)).toEqual({ w: 12, h: 12 })
    const open = makePinEl(l, true)
    expect(open.querySelector('[data-pin-chip]')!.textContent).toContain('AP 6')
    expect(pinSize(l.text, l.pin, false).w).toBeGreaterThan(12)
  })

  it('kotak tabrakan chip melebar dengan jumlah klien', () => {
    const a = one({ alpha: 1 }).pin
    const withC = one({ clients: 120 }).pin
    expect(pinSize('AP 6', withC).w).toBeGreaterThan(pinSize('AP 6', a).w)
  })
})

describe('roomCornerPt (label ruang di sudut depan)', () => {
  // Ruang 10 x 8 m di sekitar kampus (derajat kecil)
  const m = 1 / 111_320
  const ring: [number, number][] = [[110.434, -7.0528], [110.434 + 10 * m, -7.0528], [110.434 + 10 * m, -7.0528 + 8 * m], [110.434, -7.0528 + 8 * m]]
  it('dekat sudut selatan-barat, di dalam ruang, bukan di tengah', async () => {
    const { roomCornerPt } = await import('../src/components/labels3d')
    const { pointInRing, center } = await import('../src/geo')
    const p = roomCornerPt(ring)
    const c = center(ring)
    expect(pointInRing(p, ring)).toBe(true)
    expect(p[0]).toBeLessThan(c[0])
    expect(p[1]).toBeLessThan(c[1])
  })
  it('label ruang dengan corner memakai titik sudut', async () => {
    const { buildRoomLabels3d, roomCornerPt } = await import('../src/components/labels3d')
    const [l] = buildRoomLabels3d([{ text: 'LTT.1.01', ring, building: 'b', level: 0, active: true, corner: true }], MAP.light)
    const p = roomCornerPt(ring)
    expect(l.pos[0]).toBeCloseTo(p[0], 9)
    expect(l.pos[1]).toBeCloseTo(p[1], 9)
  })
})
