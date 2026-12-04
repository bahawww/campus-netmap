import { describe, expect, it } from 'vitest'
import { placeLabels } from '../src/bldLabel'

// Kotak persegi panjang (derajat) di sekitar lintang kampus; 1e-5 derajat ≈ 1,1 m
const rect = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
const X = 112.7, Y = -7.28
const first = (p: ReturnType<typeof placeLabels>, id: string) => p.get(id)?.[0]
const anchors = (p: ReturnType<typeof placeLabels>, id: string) => p.get(id)?.map((x) => x.anchor) ?? []
const SIDES = ['bottom', 'left', 'right', 'top']

describe('placeLabels', () => {
  it('gedung lapang: tengah lebih dulu', () => {
    const p = placeLabels([{ id: 'a', name: 'GKT', outline: rect(X, Y, 6e-4, 4e-4) }])
    expect(first(p, 'a')).toEqual({ anchor: 'center', offset: [0, 0] })
  })
  it('gedung kecil dempet tetangga di kanan: label di kiri (anchor right), sisi tertutup dan tengah tidak ditawarkan', () => {
    const p = placeLabels([
      { id: 'm', name: 'Mushola', outline: rect(X, Y, 1e-4, 1e-4) },
      { id: 'g', name: 'GKT', outline: rect(X + 1.3e-4, Y - 3e-4, 6e-4, 6e-4) },
    ])
    expect(anchors(p, 'm')).toContain('right')
    expect(anchors(p, 'm')).not.toContain('left')
    expect(anchors(p, 'm')).not.toContain('center')
    expect(first(p, 'g')?.anchor).toBe('center')
  })
  it('nama lebih lebar dari denah sendiri: hanya posisi di luar', () => {
    const p = placeLabels([{ id: 'l', name: 'Gd. AB Lama', outline: rect(X, Y, 2e-4, 1.5e-4) }])
    expect([...anchors(p, 'l')].sort()).toEqual(SIDES)
  })
  it('terkepung di semua sisi dan nama tak muat di denah: label tidak digambar', () => {
    const c = { id: 'c', name: 'Kandok', outline: rect(X, Y, 1e-4, 1e-4) }
    const ring = [
      rect(X - 6e-4, Y - 6e-4, 5.9e-4, 13e-4), rect(X + 1.1e-4, Y - 6e-4, 6e-4, 13e-4),
      rect(X, Y + 1.1e-4, 1e-4, 6e-4), rect(X, Y - 6.1e-4, 1e-4, 6e-4),
    ].map((outline, i) => ({ id: `n${i}`, name: 'N', outline }))
    expect(placeLabels([c, ...ring]).get('c')).toEqual([])
  })
  it('sisi yang hanya tersenggol sedikit pun tidak dipakai', () => {
    const c = { id: 'c', name: 'Kandok', outline: rect(X, Y, 1e-4, 1e-4) }
    const ring = [
      rect(X - 6e-4, Y, 5.9e-4, 1e-4), rect(X + 1.1e-4, Y, 6e-4, 1e-4),
      rect(X - 2e-4, Y + 1.1e-4, 5e-4, 6e-4), rect(X, Y - 1.2e-4, 1e-4, 0.4e-4),
    ].map((outline, i) => ({ id: `n${i}`, name: 'N', outline }))
    expect(placeLabels([c, ...ring]).get('c')).toEqual([])
  })
})

describe('placeLabels: lebar label', () => {
  it('nama yang terbungkus dua baris dan muat: tengah', () => {
    const p = placeLabels([{ id: 'g', name: 'GKS UPA Bahasa', outline: rect(X, Y, 8e-4, 8e-4) }])
    expect(first(p, 'g')).toEqual({ anchor: 'center', offset: [0, 0] })
  })
  it('label sedikit lebih lebar dari gedung kecil: keempat sisi luar, tanpa tengah', () => {
    const p = placeLabels([{ id: 'a', name: 'Lab AK', outline: rect(X, Y, 2.2e-4, 2.2e-4) }])
    expect([...anchors(p, 'a')].sort()).toEqual(SIDES)
  })
})

describe('placeLabels: zoom', () => {
  it('tepi dalam teks samping tidak masuk ke denah di zoom maksimum label', () => {
    const p = placeLabels([{ id: 'a', name: 'Lab AK', outline: rect(X, Y, 2.2e-4, 2.2e-4) }])
    const r = -p.get('a')!.find((x) => x.anchor === 'right')!.offset[0]
    const halfPx = ((2.2e-4 / 2) * 111320 * Math.cos((Y * Math.PI) / 180)) / ((156543.03 * Math.cos((Y * Math.PI) / 180)) / 2 ** 17.5 / 2)
    expect(r * 13.25).toBeGreaterThanOrEqual(halfPx)
  })
  it('muat di tengah pada zoom 17, tetapi di zoom 16 gedung terlalu kecil sehingga tengah tidak dipakai', () => {
    const b = [{ id: 'g', name: 'GKS UPA Bahasa', outline: rect(X, Y, 4e-4, 3e-4) }]
    expect(first(placeLabels(b, 17, 17.5), 'g')?.anchor).toBe('center')
    expect(anchors(placeLabels(b, 16, 17), 'g')).not.toContain('center')
  })
})

describe('placeLabels: tepi kampus', () => {
  it('gedung paling timur: posisi yang keluar dari batas kampus dicoba terakhir', () => {
    const p = placeLabels([
      { id: 'w', name: 'GKT', outline: rect(X, Y - 8e-4, 6e-4, 6e-4) },
      { id: 'e', name: 'Direktorat', outline: rect(X + 12e-4, Y + 2e-4, 2e-4, 2e-4) },
    ])
    const order = anchors(p, 'e')
    expect(order[0]).toBe('right') // teks di barat gedung, masih di dalam kampus
    expect(order[order.length - 1]).toBe('left') // teks di timur paling jauh keluar kampus
  })
})

describe('placeLabels: kabel backbone', () => {
  it('kabel lewat tengah gedung lebar: label digeser di dalam denah menjauhi kabel', () => {
    const b = [{ id: 'm', name: 'MST', outline: rect(X, Y, 8e-4, 4e-4) }]
    const cable: [number, number][] = [[X + 4e-4, Y - 2e-4], [X + 4e-4, Y + 6e-4]] // vertikal tepat di tengah
    const p = placeLabels(b, 17, 17.5, [cable])
    expect(first(p, 'm')?.anchor).toBe('center')
    expect(first(p, 'm')?.offset[0]).not.toBe(0)
    expect(p.get('m')?.some((x) => x.anchor === 'center' && x.offset[0] === 0 && x.offset[1] === 0)).toBe(false)
  })
  it('kabel menutup sisi barat gedung kecil: posisi barat tidak ditawarkan', () => {
    const b = [{ id: 'k', name: 'Lab AK', outline: rect(X, Y, 2.2e-4, 2.2e-4) }]
    const cable: [number, number][] = [[X - 2e-4, Y - 3e-4], [X - 2e-4, Y + 5e-4]] // vertikal di barat gedung
    expect(anchors(placeLabels(b, 17, 17.5, [cable]), 'k')).not.toContain('right')
  })
  it('kabel menyilang di semua posisi: label tetap ada, ditandai cable (diberi pelat), tidak pernah kosong karena kabel', () => {
    const b = [{ id: 'l', name: 'LTT', outline: rect(X, Y, 2e-4, 2e-4) }]
    const v: [number, number][] = [[X + 1e-4, Y - 8e-4], [X + 1e-4, Y + 8e-4]]
    const h: [number, number][] = [[X - 8e-4, Y + 1e-4], [X + 8e-4, Y + 1e-4]]
    const ps = placeLabels(b, 17, 17.5, [v, h]).get('l')!
    expect(ps.length).toBeGreaterThan(0)
    expect(ps.every((x) => x.cable)).toBe(true)
  })
})
