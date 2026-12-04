// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { URL as NodeURL, fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  alarmCardMeta,
  alertCountTone,
  buildingCardMeta,
  dataBasi,
  ratioCardTone,
  rotasiDetik,
  semuaSehat,
} from '../src/kiosk'

// Modul live/collab membuka koneksi saat diimpor: arahkan ke port mati. Peta (maplibre/WebGL) tidak dibutuhkan.
vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
vi.mock('../src/components/MapView', () => ({ default: () => null }))

const stripComments = (src: string) => src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')

describe('rotasiDetik', () => {
  it('bawaan 30 bila kosong atau tidak valid', () => {
    expect(rotasiDetik('')).toBe(30)
    expect(rotasiDetik('?rotasi=abc')).toBe(30)
    expect(rotasiDetik('?rotasi=0')).toBe(30)
    expect(rotasiDetik('?rotasi=-5')).toBe(30)
  })
  it('memakai nilai dan membatasi rentang', () => {
    expect(rotasiDetik('?rotasi=45')).toBe(45)
    expect(rotasiDetik('?rotasi=1')).toBe(5)
    expect(rotasiDetik('?rotasi=99999')).toBe(3600)
  })
})

describe('dataBasi', () => {
  it('basi bila belum pernah diperbarui', () => expect(dataBasi(undefined, 1000, 10_000)).toBe(true))
  it('segar sampai 3x interval, basi sesudahnya', () => {
    expect(dataBasi(1, 30_001, 10_000)).toBe(false)
    expect(dataBasi(1, 30_002, 10_000)).toBe(true)
  })
})

describe('pemetaan nada status kartu Kiosk', () => {
  it('buildingCardMeta memetakan tiap kondisi gedung ke satu nada dan label bahasa Indonesia', () => {
    expect(buildingCardMeta('online')).toEqual({ tone: 'success', label: 'Normal' })
    expect(buildingCardMeta('warning')).toEqual({ tone: 'warning', label: 'Sebagian mati' })
    expect(buildingCardMeta('down')).toEqual({ tone: 'error', label: 'Mati' })
    expect(buildingCardMeta('unknown')).toEqual({ tone: 'neutral', label: 'Tak diketahui' })
  })

  it('alarmCardMeta memetakan status alarm ke satu nada dan label bahasa Indonesia', () => {
    expect(alarmCardMeta('open')).toEqual({ tone: 'error', label: 'Terbuka' })
    expect(alarmCardMeta('ack')).toEqual({ tone: 'warning', label: 'Ditangani' })
    expect(alarmCardMeta('suppressed')).toEqual({ tone: 'neutral', label: 'Diredam' })
  })

  it('ratioCardTone memilih neutral/success/warning/error sesuai proporsi sehat', () => {
    expect(ratioCardTone(0, 0)).toBe('neutral')
    expect(ratioCardTone(28, 28)).toBe('success')
    expect(ratioCardTone(27, 28)).toBe('warning')
    expect(ratioCardTone(0, 28)).toBe('error')
  })

  it('alertCountTone memilih error bila ada gangguan, success bila nol dan terpantau, neutral bila belum terpantau', () => {
    expect(alertCountTone(2, true)).toBe('error')
    expect(alertCountTone(1, false)).toBe('error')
    expect(alertCountTone(0, true)).toBe('success')
    expect(alertCountTone(0, false)).toBe('neutral')
  })
})

describe('kontrak keterbacaan Kiosk TV/proyektor (Opsi 0)', () => {
  const src = readFileSync(fileURLToPath(new NodeURL('../src/pages/Kiosk.tsx', import.meta.url)), 'utf8') // URL Node: global URL di happy-dom milik jendela uji
  const code = stripComments(src)

  it('tidak memuat teks di bawah 14px atau text-[Npx]', () => {
    expect(code).not.toMatch(/\btext-(?:micro|caption|xs)\b/)
    expect(code).not.toMatch(/\btext-body(?!-lg)\b/)
    expect(code).not.toMatch(/text-\[[0-9.]+(?:px|rem|em)\]/)
  })

  it("angka utama memakai sans tabular-nums (Text size 4xl, hasTabularNumbers), bukan mono", () => {
    expect(code).not.toContain("font-mono")
    expect(code).toContain("hasTabularNumbers")
    expect(code).toContain('size="4xl"')
  })

  it("ikon bold untuk dibaca dari jauh, tanpa komponen ui lama, tanpa warna mentah", () => {
    expect(code).toContain("from '@solar-icons/react/bold/")
    expect(code).toContain("from '@astryxdesign/core/StatusDot'")
    expect(code).not.toMatch(/from '\.\.\/components\/ui\//)
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsl\(/)
    expect(code).not.toContain("<strong>")
  })

  it("mengikuti tema sistem (tidak memaksa .dark) dan tanpa ThemeToggle", () => {
    expect(code).not.toContain("classList.add('dark')")
    expect(code).not.toContain("ThemeToggle")
  })

  it('mempertahankan rotasi, kontrol jeda/lanjut, tablist, dan reduced-motion', () => {
    expect(code).toContain('rotasiDetik(search)')
    expect(code).toContain('dataBasi(')
    expect(code).toContain("'Jeda'")
    expect(code).toContain("'Lanjut'")
    expect(code).toContain('role="tablist"')
    expect(code).toContain('role="tab"')
    expect(code).toContain("<Hub play")
    expect(code).toContain("semuaSehat(")
    expect(code).toContain("motion-reduce:transition-none")
  })

  it("figur Hub hanya saat semua sehat (semuaSehat)", () => {
    const ok = { monitored: 28, down: 0, openAlarms: 0, basi: false }
    expect(semuaSehat(ok)).toBe(true)
    expect(semuaSehat({ ...ok, down: 1 })).toBe(false)
    expect(semuaSehat({ ...ok, openAlarms: 1 })).toBe(false)
    expect(semuaSehat({ ...ok, basi: true })).toBe(false)
    expect(semuaSehat({ ...ok, monitored: 0 })).toBe(false)
  })

  it('render SSR menghasilkan landmark <h1>, konten bahasa Indonesia, dan tombol tema tanpa error', async () => {
    const g = globalThis as Record<string, unknown>
    if (typeof g.location === 'undefined') {
      g.location = { pathname: '/dinding', search: '', hash: '', protocol: 'http:', host: '127.0.0.1', origin: 'http://127.0.0.1' }
    }
    // SSR tanpa rAF: animasi masuk Astryx (FieldStatus) memanggilnya saat render
    if (typeof g.requestAnimationFrame === 'undefined') g.requestAnimationFrame = (cb: () => void) => setTimeout(cb, 0)
    if (typeof g.document === 'undefined') {
      g.document = {
        hidden: false,
        fullscreenElement: null,
        documentElement: { classList: { toggle() {}, add() {}, remove() {} } },
        addEventListener() {},
        removeEventListener() {},
      }
    }
    if (typeof g.window === 'undefined') {
      g.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} }
    }

    const { default: Kiosk } = await import('../src/pages/Kiosk')
    const html = renderToStaticMarkup(createElement(Kiosk))
    expect([...html.matchAll(/<h1\b/g)].length).toBe(1)
    expect(html).toContain('Layar dinding NetTwin')
    expect(html).toContain('Alarm aktif')
    expect(html).toContain('Status gedung')
    expect(html).toContain('Ringkasan jaringan')
    expect(html).toContain('Perangkat bermasalah')
    expect(html).toContain('Data basi')
    expect(html).not.toContain('DATA BASI')
  }, 30_000) // render halaman memuat seluruh pohon modul Astryx: ~4,5 dtk sendirian, lebih di bawah beban paralel
})

describe('DD3: zona alarm menghitung "+N alarm lainnya" dari konstanta SHOWN yang sama dengan slice', () => {
  it('27 alarm terbuka: tampil SHOWN baris dan +(27 - SHOWN) lainnya', async () => {
    const { render, cleanup } = await import('@testing-library/react')
    const { useDataStore } = await import('../src/dataStore')
    const { useAlarms } = await import('../src/alarms')
    const { default: Kiosk, SHOWN } = await import('../src/pages/Kiosk')
    const fc = { type: 'FeatureCollection', features: [] }
    const active = Array.from({ length: 27 }, (_, i) => ({
      id: i + 1, device: `ap${i}`, name: `AP ${i}`, kind: 'down', opened: 1_000 + i, state: 'open', ack_by: null, ack_at: null,
      resolved_at: null, note: null, suppressed: 0, parent: null, escalations: 0,
    }))
    useDataStore.setState({ data: { buildings: [], rooms: fc, devices: fc, links: [], doors: fc } as never, error: undefined })
    useAlarms.setState({ active: active as never })
    try {
      const { getByLabelText, container } = render(createElement(Kiosk))
      expect(SHOWN).toBe(5)
      expect(getByLabelText('Daftar alarm aktif').querySelectorAll('li')).toHaveLength(SHOWN)
      expect(container.textContent).toContain(`+${27 - SHOWN} alarm lainnya`)
      expect(container.textContent).not.toContain('+19 alarm lainnya')
    } finally {
      cleanup()
      useDataStore.setState({ data: null, error: undefined })
      useAlarms.setState({ active: [] })
    }
  }, 30_000) // render halaman memuat seluruh pohon modul Astryx: ~4,5 dtk sendirian, lebih di bawah beban paralel
})
