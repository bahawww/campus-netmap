import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  alarmCardMeta,
  alertCountTone,
  buildingCardMeta,
  dataBasi,
  ratioCardTone,
  rotasiDetik,
} from '../src/kiosk'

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
  const src = readFileSync(new URL('../src/pages/Kiosk.tsx', import.meta.url), 'utf8')
  const code = stripComments(src)

  it('pil "Mati" di Kiosk solid merah (keputusan owner Q7), bukan tint seperti di app', () => {
    expect(code).toContain("error: 'border-(--color-error-fill) bg-(--color-error-fill) text-(--color-on-fill)'")
  })

  it('tidak memuat teks di bawah 14px atau text-[Npx]', () => {
    expect(code).not.toMatch(/\btext-(?:micro|caption|xs)\b/)
    expect(code).not.toMatch(/\btext-body(?!-lg)\b/)
    expect(code).not.toMatch(/text-\[[0-9.]+(?:px|rem|em)\]/)
  })

  it('angka utama memakai sans tabular-nums berukuran 40-64px (text-wall / text-5xl / text-6xl)', () => {
    expect(code).not.toContain('font-mono')
    expect(code).toContain('tabular-nums')
    expect(code).toContain('text-wall')
    expect(code).toContain('text-5xl')
    expect(code).toContain('text-6xl')
  })

  it('memakai garis dan ikon tebal (>=2px) serta tint surface-* per status tanpa warna mentah', () => {
    expect(code).toContain('border-2')
    expect(code).toContain('border-b-2')
    expect(code).toContain('divide-y-2')
    expect(code).toContain("from '@solar-icons/react/bold/") // ikon tebal untuk dibaca dari jauh
    expect(code).toContain('bg-(--color-surface-success)')
    expect(code).toContain('bg-(--color-surface-warning)')
    expect(code).toContain('bg-(--color-surface-error)')
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsl\(/)
    expect(code).not.toContain('<strong>')
  })

  it('mengikuti tema sistem (tidak memaksa .dark) dan menyediakan toggle tema', () => {
    expect(code).not.toContain("classList.add('dark')")
    expect(code).toContain('<ThemeToggle')
  })

  it('mempertahankan rotasi, kontrol jeda/lanjut, tablist, dan reduced-motion', () => {
    expect(code).toContain('rotasiDetik(search)')
    expect(code).toContain('dataBasi(')
    expect(code).toContain("'Jeda'")
    expect(code).toContain("'Lanjut'")
    expect(code).toContain('role="tablist"')
    expect(code).toContain('role="tab"')
    expect(code).toContain('motion-reduce:animate-none')
    expect(code).toContain('motion-reduce:transition-none')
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
    expect(html).toContain('Tema:')
  })
})
