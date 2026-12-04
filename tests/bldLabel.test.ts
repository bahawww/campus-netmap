import { describe, expect, it } from 'vitest'
import { placeLabels } from '../src/bldLabel'

// Kotak persegi panjang (derajat) di sekitar lintang kampus; 1e-5 derajat ≈ 1,1 m
const rect = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
const X = 112.7, Y = -7.28
const first = (p: ReturnType<typeof placeLabels>, id: string) => p.get(id)?.[0]

describe('placeLabels', () => {
  it('gedung lapang: label di tengah saja', () => {
    const p = placeLabels([{ id: 'a', name: 'GKT', outline: rect(X, Y, 6e-4, 4e-4) }])
    expect(p.get('a')).toEqual([{ anchor: 'center', radial: 0 }])
  })
  it('gedung kecil dempet tetangga di kanan: label pindah ke kiri (anchor right), sisi yang tertutup tidak ditawarkan', () => {
    const p = placeLabels([
      { id: 'm', name: 'Mushola', outline: rect(X, Y, 1e-4, 1e-4) },
      { id: 'g', name: 'GKT', outline: rect(X + 1.3e-4, Y - 3e-4, 6e-4, 6e-4) },
    ])
    expect(first(p, 'm')?.anchor).toBe('right')
    expect(first(p, 'm')?.radial).toBeGreaterThan(0)
    expect(p.get('m')?.map((x) => x.anchor)).not.toContain('left')
    expect(p.get('m')?.map((x) => x.anchor)).not.toContain('center')
    expect(first(p, 'g')?.anchor).toBe('center')
  })
  it('nama lebih lebar dari denah sendiri: label di luar meski tak ada tetangga dempet', () => {
    const p = placeLabels([{ id: 'l', name: 'Gd. AB Lama', outline: rect(X, Y, 2e-4, 1.5e-4) }])
    expect(p.get('l')?.map((x) => x.anchor).sort()).toEqual(['bottom', 'left', 'right', 'top'])
  })
  it('terkepung di semua sisi dan nama tak muat di denah: tidak ada posisi, label tidak digambar', () => {
    const c = { id: 'c', name: 'Kandok', outline: rect(X, Y, 1e-4, 1e-4) }
    const ring = [
      rect(X - 6e-4, Y - 6e-4, 5.9e-4, 13e-4), rect(X + 1.1e-4, Y - 6e-4, 6e-4, 13e-4),
      rect(X, Y + 1.1e-4, 1e-4, 6e-4), rect(X, Y - 6.1e-4, 1e-4, 6e-4),
    ].map((outline, i) => ({ id: `n${i}`, name: 'N', outline }))
    expect(placeLabels([c, ...ring]).get('c')).toEqual([])
  })
  it('sisi yang hanya tersenggol sedikit pun tidak dipakai', () => {
    const c = { id: 'c', name: 'Kandok', outline: rect(X, Y, 1e-4, 1e-4) }
    // kiri, kanan, utara tertutup; selatan tersenggol sedikit
    const ring = [
      rect(X - 6e-4, Y, 5.9e-4, 1e-4), rect(X + 1.1e-4, Y, 6e-4, 1e-4),
      rect(X - 2e-4, Y + 1.1e-4, 5e-4, 6e-4), rect(X, Y - 1.2e-4, 1e-4, 0.4e-4),
    ].map((outline, i) => ({ id: `n${i}`, name: 'N', outline }))
    expect(placeLabels([c, ...ring]).get('c')).toEqual([])
  })
})

describe('placeLabels: lebar label', () => {
  it('nama yang terbungkus dua baris dan muat: tetap di tengah', () => {
    const p = placeLabels([{ id: 'g', name: 'GKS UPA Bahasa', outline: rect(X, Y, 8e-4, 8e-4) }])
    expect(first(p, 'g')?.anchor).toBe('center')
  })
  it('label sedikit lebih lebar dari gedung kecil: pindah keluar', () => {
    const p = placeLabels([{ id: 'a', name: 'Lab AK', outline: rect(X, Y, 2.2e-4, 2.2e-4) }])
    expect(p.get('a')?.length).toBe(4) // gedung tunggal: tengah tidak dipakai, keempat sisi ditawarkan
  })
})

describe('placeLabels: jarak tetap di luar denah sampai zoom 17,5', () => {
  it('tepi dalam teks samping tidak masuk ke denah di zoom maksimum label', () => {
    const outline = rect(X, Y, 2.2e-4, 2.2e-4)
    const r = first(placeLabels([{ id: 'a', name: 'Lab AK', outline }]), 'a')!.radial
    const halfPx = (2.2e-4 / 2) * 111320 * Math.cos((Y * Math.PI) / 180) / ((156543.03 * Math.cos((Y * Math.PI) / 180)) / 2 ** 17.5 / 2)
    expect(r * 13.25).toBeGreaterThanOrEqual(halfPx)
  })
})

describe('placeLabels: rentang zoom', () => {
  it('muat di tengah pada zoom 17, tetapi di zoom 16 gedung terlalu kecil sehingga label keluar', () => {
    const b = [{ id: 'g', name: 'GKS UPA Bahasa', outline: rect(X, Y, 4e-4, 3e-4) }]
    expect(first(placeLabels(b, 17, 17.5), 'g')?.anchor).toBe('center')
    expect(first(placeLabels(b, 16, 17), 'g')?.anchor).not.toBe('center')
  })
})

describe('placeLabels: tepi kampus', () => {
  it('gedung paling timur: posisi yang keluar dari batas kampus dicoba terakhir', () => {
    const p = placeLabels([
      { id: 'w', name: 'GKT', outline: rect(X, Y - 8e-4, 6e-4, 6e-4) },
      { id: 'e', name: 'Direktorat', outline: rect(X + 12e-4, Y + 2e-4, 2e-4, 2e-4) },
    ])
    const order = p.get('e')!.map((x) => x.anchor)
    expect(order[0]).toBe('right') // teks di barat gedung, masih di dalam kampus
    expect(order[order.length - 1]).toBe('left') // teks di timur paling jauh keluar kampus
  })
})
