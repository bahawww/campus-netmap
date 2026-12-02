import { beforeEach, describe, expect, it } from 'vitest'
import {
  LABEL_MIN_ZOOM,
  LABEL_Z_OFFSET,
  buildLabels3d,
  labelBox,
  overlaps,
  isLabelVisible,
  labelPos3d,
  labelStyle3d,
  type Label3dSource,
} from '../src/components/labels3d'
import { FLOOR_H, Z_EXAG, deviceCube, setFloorHeights } from '../src/links'
import { MAP } from '../src/mapPalette'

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
    expect(labelPos3d(pt, 'B', 1)).toEqual([pt[0], pt[1], FLOOR_H * Z_EXAG + 4.1 + LABEL_Z_OFFSET])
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
    })
    expect(labels[0]).toEqual({
      text: 'AP-201',
      pos: [110.431, -7.051, 7.5 * Z_EXAG + 4.1 + LABEL_Z_OFFSET],
      z0: 7.5,
      off: 4.1 + LABEL_Z_OFFSET,
      color: MAP.light.sig.down,
      halo: MAP.light.room.halo,
    })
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
