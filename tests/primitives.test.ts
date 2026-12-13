import { readFileSync, readdirSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { durations } from '../src/formwork/motionTokens'
import { ConfirmAction } from '../src/components/ConfirmAction'
import { cx } from '../src/ui'
import * as formworkStyles from '../src/formwork/styles'
import * as legacyUi from '../src/ui'

// src/components/ui/ sudah dihapus (M10a): cakupan pindah ke bridgeFiles dan primitif baru di src/components/
const uiFiles: ReadonlyArray<readonly [string, string]> = []

const bridgeFiles = [
  ['src/formwork/styles.ts', readFileSync(new URL('../src/formwork/styles.ts', import.meta.url), 'utf8')],
  ['src/ui.ts', readFileSync(new URL('../src/ui.ts', import.meta.url), 'utf8')],
  ['src/cx.ts', readFileSync(new URL('../src/cx.ts', import.meta.url), 'utf8')],
  ['src/toast.tsx', readFileSync(new URL('../src/toast.tsx', import.meta.url), 'utf8')],
  ['src/components/PageHeader.tsx', readFileSync(new URL('../src/components/PageHeader.tsx', import.meta.url), 'utf8')],
  ['src/components/ErrorState.tsx', readFileSync(new URL('../src/components/ErrorState.tsx', import.meta.url), 'utf8')],
  ['src/components/ConnectionStatus.tsx', readFileSync(new URL('../src/components/ConnectionStatus.tsx', import.meta.url), 'utf8')],
  ['src/components/SplitPane.tsx', readFileSync(new URL('../src/components/SplitPane.tsx', import.meta.url), 'utf8')],
  ['src/components/TabPanel.tsx', readFileSync(new URL('../src/components/TabPanel.tsx', import.meta.url), 'utf8')],
] as const

const ALL_PRIMITIVE_FILES = [
  ...bridgeFiles,
]

describe('kontrak kelas isian native & helper jembatan (src/ui.ts)', () => {
  it('input/select memakai token peran dan tinggi token ctl; select menambah kursor pointer', () => {
    expect(legacyUi.input).toContain('h-ctl')
    expect(legacyUi.input).toContain('border-(--color-border-strong)')
    expect(legacyUi.input).toContain('focus-visible:outline-2')
    expect(legacyUi.input).toContain('pointer-coarse:min-h-11')
    expect(legacyUi.select).toContain(legacyUi.input)
    expect(legacyUi.select).toContain('cursor-pointer')
  })

  it('cx membuang nilai falsy dan menggabungkan kelas dengan spasi', () => {
    expect(cx('a', false, null, undefined, 0, 'b')).toBe('a b')
    expect(legacyUi.cx).toBe(cx)
  })
})

describe('pagar kebersihan primitif (anti-slop & satu sumber token)', () => {
  const FORBIDDEN: ReadonlyArray<[string, RegExp]> = [
    ['kelas palet Tailwind mentah', /\b(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary)-\d{2,3}\b/],
    ['kelas warna bernama white/black', /\b(?:bg|text|border|ring|backdrop:bg)-(?:white|black)(?:\/\d+)?\b/],
    ['token lama var(--status-*)', /var\(--status-/],
    ['token lama dash-*', /\bdash-/],
    ['kelas slop (backdrop-blur/rounded-2xl/shadow-xs/shadow-2xl/transition-all)', /\b(?:backdrop-blur|rounded-2xl|shadow-xs|shadow-2xl|transition-all)\b/],
  ]

  it('tidak ada kelas/token terlarang di src/components/ui/*, formwork/styles.ts, src/ui.ts, src/cx.ts, src/toast.tsx, dan primitif yang dipindah ke src/components/', () => {
    const hits: string[] = []
    for (const [file, src] of ALL_PRIMITIVE_FILES) {
      const codeOnly = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      for (const [label, re] of FORBIDDEN) {
        const m = re.exec(codeOnly)
        if (m) hits.push(`${file}: ${label} (${m[0]})`)
      }
    }
    expect(hits).toEqual([])
  })

  it('DeviceStatus memakai label Indonesia dan ikon bentuk (tanpa pil berwarna penuh)', () => {
    const src = readFileSync(new URL('../src/components/DeviceStatus.tsx', import.meta.url), 'utf8')
    for (const label of ['Normal', 'Mati', 'Peringatan', 'Tak diketahui', 'Pemeliharaan']) {
      expect(src).toContain(`'${label}'`)
    }
    expect(src).toContain('<StatusIcon')
    expect(src).not.toMatch(/surface-(?:success|warning|error)\)|-fill\)/)
  })

  it('src/components/ui/index.ts tidak lagi ada (M10a menghapusnya)', () => {
    expect(() => readFileSync(new URL('../src/components/ui/index.ts', import.meta.url), 'utf8')).toThrow()
  })
})

describe('primitif showcase Opsi 0: Toast, motion', () => {
  const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el)
  const box = (h: string) => /<div[^>]*role="group"[^>]*>/.exec(h)?.[0].match(/class="([^"]*)"/)?.[1] ?? ''

  it('Toast dirender Astryx (useToast + LayerProvider); tombol aksi memakai Button Astryx, tanpa pil tinta buatan sendiri', () => {
    const src = readFileSync(new URL('../src/toast.tsx', import.meta.url), 'utf8')
    expect(src).toContain("from '@astryxdesign/core/Toast'")
    expect(src).toContain("from '@astryxdesign/core/Button'")
    expect(src).not.toContain('rounded-full bg-(--color-ink)')
    expect(src).not.toContain('ON_INK_BTN')
  })

  it('token stagger 40ms sama di motionTokens.ts dan tokens.css; utilitas enter mati di reduced-motion', () => {
    const css = readFileSync(new URL('../src/formwork/tokens.css', import.meta.url), 'utf8')
    expect(durations.stagger).toBe('40ms')
    expect(css).toContain(`--motion-stagger: ${durations.stagger};`)
    const util = css.slice(css.indexOf('@utility enter'))
    expect(util).toMatch(/animation-delay: calc\(min\(var\(--i, 0\), 8\) \* var\(--motion-stagger\)\)/)
    expect(util.slice(0, util.indexOf('\n}'))).toMatch(/prefers-reduced-motion: reduce\) \{ animation: none; \}/)
    expect(formworkStyles.enterDelay(3)).toEqual({ '--i': 3 })
    expect(formworkStyles.enterCls).toBe('enter')
  })

  it('kerangka muat memakai Skeleton Astryx', () => {
    const skel = readFileSync(new URL('../src/components/Skeletons.tsx', import.meta.url), 'utf8')
    expect(skel).toContain("from '@astryxdesign/core/Skeleton'")
  })

  it('ConfirmAction merender tombol pemicu saat diam dan konfirmasi inline dengan aria-live="polite" saat terbuka', () => {
    const idle = html(createElement(ConfirmAction, {
      label: 'Hapus denah',
      question: 'Hapus denah latar?',
      body: 'Ruangan tetap aman.',
      confirmText: 'Hapus',
      danger: true,
      onConfirm: () => {},
    }))
    expect(idle).toContain('>Hapus denah<')
    expect(idle).not.toContain('Hapus denah latar?')

    const openDanger = html(createElement(ConfirmAction, {
      open: true,
      question: 'Hapus denah latar?',
      body: 'Ruangan tetap aman.',
      confirmText: 'Hapus',
      danger: true,
      onConfirm: () => {},
    }))
    expect(openDanger).toContain('aria-live="polite"')
    expect(openDanger).toContain('Hapus denah latar?')
    expect(openDanger).toContain('Ruangan tetap aman.')
    const openPlain = html(createElement(ConfirmAction, { open: true, question: 'Hapus denah latar?', confirmText: 'Hapus', onConfirm: () => {} }))
    expect(box(openDanger)).not.toBe(box(openPlain)) // danger memberi tint error: kelas kotak berbeda
    expect(openDanger).toContain('>Hapus<')
    expect(openDanger).toContain('>Batal<')

    const openNormal = html(createElement(ConfirmAction, {
      open: true,
      question: 'Terapkan perubahan?',
      confirmText: 'Terapkan',
      onConfirm: () => {},
    }))
    expect(box(openNormal)).toBe(box(openPlain)) // tanpa danger: kelas kotak sama dengan konfirmasi biasa lain
    expect(box(openNormal)).not.toBe('')
    expect(openNormal).toContain('>Terapkan<')
    expect(openNormal).toContain('>Batal<')
  })
})

