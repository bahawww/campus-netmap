import { readFileSync, readdirSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Card, KpiTile } from '../src/formwork/ui'
import { durations } from '../src/formwork/motionTokens'
import { ConfirmAction } from '../src/components/ConfirmAction'
import { DataTable } from '../src/components/ui/DataTable'
import { cx } from '../src/components/ui/cx'
import * as formworkStyles from '../src/formwork/styles'
import * as legacyUi from '../src/ui'

const uiDir = new URL('../src/components/ui/', import.meta.url)
const uiFiles = readdirSync(uiDir)
  .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
  .map((f) => [f, readFileSync(new URL(f, uiDir), 'utf8')] as const)

const bridgeFiles = [
  ['src/formwork/styles.ts', readFileSync(new URL('../src/formwork/styles.ts', import.meta.url), 'utf8')],
  ['src/formwork/ui.tsx', readFileSync(new URL('../src/formwork/ui.tsx', import.meta.url), 'utf8')],
  ['src/ui.ts', readFileSync(new URL('../src/ui.ts', import.meta.url), 'utf8')],
] as const

const ALL_PRIMITIVE_FILES = [
  ...uiFiles.map(([f, s]) => [`src/components/ui/${f}`, s] as const),
  ...bridgeFiles,
]

describe('kontrak kelas isian native & helper jembatan (src/ui.ts)', () => {
  it('input/inputSm/select memakai token peran dan tinggi 8/7; select menambah kursor pointer', () => {
    expect(legacyUi.input).toContain('h-8')
    expect(legacyUi.input).toContain('border-(--color-border-strong)')
    expect(legacyUi.input).toContain('focus-visible:outline-2')
    expect(legacyUi.input).toContain('pointer-coarse:min-h-11')
    expect(legacyUi.inputSm).toContain('h-7')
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

  it('tidak ada kelas/token terlarang di src/components/ui/*, formwork/styles.ts, formwork/ui.tsx, dan src/ui.ts', () => {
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

  it('DeviceStatus memakai label Indonesia dan titik StatusDot (tanpa pil berwarna penuh)', () => {
    const src = readFileSync(new URL('../src/components/DeviceStatus.tsx', import.meta.url), 'utf8')
    for (const label of ['Normal', 'Mati', 'Peringatan', 'Tak diketahui', 'Pemeliharaan']) {
      expect(src).toContain(`'${label}'`)
    }
    expect(src).toContain('<StatusDot')
    expect(src).not.toMatch(/surface-(?:success|warning|error)\)|-fill\)/)
  })

  it('src/components/ui/index.ts mengekspor primitif inti yang tersisa (M10b)', () => {
    const indexSrc = readFileSync(new URL('../src/components/ui/index.ts', import.meta.url), 'utf8')
    for (const sym of [
      'Tabs', 'TabPanel', 'Dialog', 'Drawer', 'EmptyState', 'ErrorState',
      'Toaster', 'toast', 'ConnectionStatus',
      'Table', 'TableHead', 'TableBody', 'TableRow', 'TableTh', 'TableTd', 'DataTable',
    ]) {
      expect(indexSrc).toContain(sym)
    }
  })
})

describe('primitif showcase Opsi 0: KpiTile, Card, Toast, motion', () => {
  const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el)

  it('KpiTile bawaan: angka sans tabular --text-value di permukaan abu tanpa garis', () => {
    const out = html(createElement(KpiTile, { label: 'Alarm', value: '3' }))
    expect(out).not.toContain('font-mono')
    expect(out).toContain('tabular-nums')
    expect(out).toContain('text-value')
    expect(out).not.toContain('text-wall')
    expect(out).toContain('bg-(--color-surface)')
    expect(out).toContain('rounded-card') // 12px, keputusan owner 2026-11-30
    expect(out).not.toMatch(/\bborder\b/)
    expect(out).toContain('>Alarm<')
    expect(out).toContain('>3<')
  })

  it('KpiTile hero memakai --text-wall; delta dan sublabel hanya muncul bila diberikan', () => {
    const hero = html(createElement(KpiTile, { label: 'Perangkat aktif', value: '27/28', variant: 'hero', delta: '+1', deltaTone: 'positive', sub: 'UP dari total' }))
    expect(hero).toContain('text-wall')
    expect(hero).not.toContain('text-value')
    expect(hero).toContain('+1')
    expect(hero).toContain('text-(--color-success)')
    expect(hero).toContain('UP dari total')
    const bare = html(createElement(KpiTile, { label: 'Latensi', value: '4ms' }))
    expect(bare).not.toContain('text-(--color-success)')
    expect(bare).not.toContain('text-(--color-subtle)')
  })

  it('KpiTile spark: slot opsional di bawah angka, dibungkus aria-hidden; tanpa spark tidak ada svg', () => {
    const withSpark = html(createElement(KpiTile, { label: 'Latensi', value: '4', spark: createElement('svg', { 'data-t': 'spark' }) }))
    expect(withSpark).toMatch(/<div aria-hidden="true"><svg data-t="spark"><\/svg><\/div>/)
    expect(withSpark.indexOf('>4<')).toBeLessThan(withSpark.indexOf('data-t="spark"'))
    expect(html(createElement(KpiTile, { label: 'Latensi', value: '4' }))).not.toContain('<svg')
  })

  it('Card: bawaan tetap bergaris; plain tanpa garis di permukaan abu; float memakai shadow-float', () => {
    const outline = html(createElement(Card, { title: 'A' }, 'x'))
    expect(outline).toContain('border-(--color-border)')
    const plain = html(createElement(Card, { title: 'A', variant: 'plain' }, 'x'))
    expect(plain).not.toMatch(/\bborder\b/)
    expect(plain).toContain('bg-(--color-surface)')
    expect(plain).not.toContain('shadow-float')
    const float = html(createElement(Card, { title: 'A', variant: 'float' }, 'x'))
    expect(float).not.toMatch(/\bborder\b/)
    expect(float).toContain('shadow-float')
  })

  it('Toast dirender Astryx (useToast + LayerProvider); tombol aksi memakai Button Astryx, tanpa pil tinta buatan sendiri', () => {
    const src = readFileSync(new URL('../src/components/ui/Toast.tsx', import.meta.url), 'utf8')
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

  it('EmptyState tanpa garis tepi dengan ikon garis tipis; kerangka muat memakai Skeleton Astryx', () => {
    const empty = readFileSync(new URL('../src/components/ui/EmptyState.tsx', import.meta.url), 'utf8')
    expect(empty).not.toMatch(/\bborder\b/)
    expect(empty).toContain('[&_svg]:[stroke-width:1.5]')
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
    expect(openDanger).toContain('bg-(--color-surface-error)')
    expect(openDanger).toContain('>Hapus<')
    expect(openDanger).toContain('>Batal<')

    const openNormal = html(createElement(ConfirmAction, {
      open: true,
      question: 'Terapkan perubahan?',
      confirmText: 'Terapkan',
      onConfirm: () => {},
    }))
    expect(openNormal).toContain('bg-(--color-surface)')
    expect(openNormal).toContain('>Terapkan<')
    expect(openNormal).toContain('>Batal<')
  })
})

describe('DataTable: header lengket, teks terpotong, aria-sort', () => {
  it('memberi title pada kolom truncate, angka rata kanan, dan aria-sort pada kolom terurut', () => {
    const html = renderToStaticMarkup(createElement(DataTable<{ id: string; note: string; n: number }>, {
      caption: 'uji',
      stickyHeader: true,
      sortBy: 'n',
      sortDir: 'desc',
      onSort: () => {},
      rows: [{ id: 'a', note: 'catatan sangat panjang', n: 3 }],
      rowKey: (r) => r.id,
      columns: [
        { key: 'note', header: 'Catatan', truncate: true, cell: (r) => r.note },
        { key: 'n', header: 'Jumlah', numeric: true, sortable: true, cell: (r) => r.n },
      ],
    }))
    expect(html).toContain('title="catatan sangat panjang"')
    expect(html).toContain('max-w-0 truncate')
    expect(html).toContain('sticky top-0')
    expect(html).toContain('max-h-[60vh] overflow-y-auto')
    expect(html).toContain('aria-sort="descending"')
    expect(html).toContain('text-right')
  })
})
