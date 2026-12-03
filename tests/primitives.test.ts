import { readFileSync, readdirSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Card, KpiTile } from '../src/formwork/ui'
import { durations } from '../src/formwork/motionTokens'
import { buttonCls, iconButtonCls } from '../src/components/ui/buttonStyles'
import { InlineConfirm } from '../src/components/ui/InlineConfirm'
import { DataTable } from '../src/components/ui/DataTable'
import { cx } from '../src/components/ui/cx'
import { fieldCls } from '../src/components/ui/fieldStyles'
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

describe('kontrak buttonCls & iconButtonCls', () => {
  it('primary = biru solid --color-accent-fill + teks --color-on-fill; cta = lime lewat utilitas cta-solid (spec)', () => {
    expect(buttonCls({ variant: 'cta' }).split(' ')).toContain('cta-solid')
    const cls = buttonCls({ variant: 'primary' })
    expect(cls).toContain('bg-(--color-accent-fill)')
    expect(cls).toContain('text-(--color-on-fill)')
    expect(cls).toContain('rounded-ctl') // tombol teks konsentris di dalam kartu
    expect(cls).toContain('focus-visible:outline-2')
    expect(cls).toContain('pointer-coarse:min-h-11')
  })

  it('varian secondary, ghost, danger, danger-solid memakai token peran yang benar', () => {
    expect(buttonCls({ variant: 'secondary' })).toContain('border-(--color-border-strong)')
    expect(buttonCls({ variant: 'ghost' })).toContain('bg-transparent')
    const danger = buttonCls({ variant: 'danger' })
    expect(danger).toContain('text-(--color-error)')
    expect(danger).not.toContain('bg-(--color-error-fill)')
    const dangerSolid = buttonCls({ variant: 'danger-solid' })
    expect(dangerSolid).toContain('bg-(--color-error-fill)')
    expect(dangerSolid).toContain('text-(--color-on-fill)')
  })

  it('pressed mengganti tampilan dengan surface-accent + teks accent', () => {
    const cls = buttonCls({ variant: 'secondary', pressed: true })
    expect(cls).toContain('bg-(--color-surface-accent)')
    expect(cls).toContain('text-(--color-accent)')
  })

  it('ukuran sm/md/lg memetakan tinggi kontrol h-7/h-8/h-10', () => {
    expect(buttonCls({ size: 'sm' })).toContain('h-7')
    expect(buttonCls({ size: 'md' })).toContain('h-8')
    expect(buttonCls({ size: 'lg' })).toContain('h-10')
  })

  it('iconButtonCls mendukung secondary/ghost/map (map = kaca lewat utilitas glass) dan ukuran size-7/8/10', () => {
    const mapCls = iconButtonCls({ variant: 'map', size: 'lg' })
    expect(mapCls).not.toContain('shadow-float') // rim + bayangan dimiliki utilitas glass
    expect(mapCls.split(' ')).toContain('glass')
    expect(mapCls).toContain('size-10')
    expect(mapCls).toContain('pointer-coarse:size-11')
    expect(mapCls).not.toContain('backdrop-blur')
    expect(iconButtonCls({ size: 'sm' })).toContain('size-7')
    expect(iconButtonCls({ size: 'md' })).toContain('size-8')
    expect(iconButtonCls({ pressed: true })).toContain('bg-(--color-surface-accent)')
  })
})

describe('kontrak fieldCls & helper jembatan', () => {
  it('fieldCls mendukung ukuran sm/md dan status invalid', () => {
    const ok = fieldCls()
    expect(ok).toContain('h-8')
    expect(ok).toContain('border-(--color-border-strong)')
    expect(ok).toContain('focus-visible:outline-2')
    expect(ok).toContain('pointer-coarse:min-h-11')

    const smInvalid = fieldCls({ size: 'sm', invalid: true })
    expect(smInvalid).toContain('h-7')
    expect(smInvalid).toContain('border-(--color-error)')
  })

  it('cx membuang nilai falsy dan menggabungkan kelas dengan spasi', () => {
    expect(cx('a', false, null, undefined, 0, 'b')).toBe('a b')
  })

  it('jembatan src/formwork/styles.ts dan src/ui.ts merujuk langsung ke primitif', () => {
    expect(formworkStyles.solidBtn).toBe(buttonCls({ variant: 'primary', size: 'md' }))
    expect(formworkStyles.outlineBtn).toBe(buttonCls({ variant: 'secondary', size: 'md' }))
    expect(formworkStyles.smallBtn).toBe(buttonCls({ variant: 'secondary', size: 'sm' }))
    expect(formworkStyles.iconBtn).toBe(iconButtonCls({ variant: 'secondary', size: 'md' }))

    expect(legacyUi.btn('primary')).toBe(buttonCls({ variant: 'primary', size: 'md' }))
    expect(legacyUi.btn('default', 'sm')).toBe(buttonCls({ variant: 'secondary', size: 'sm' }))
    expect(legacyUi.btn('danger')).toBe(buttonCls({ variant: 'danger', size: 'md' }))
    expect(legacyUi.btn('ghost', 'sm')).toBe(buttonCls({ variant: 'ghost', size: 'sm' }))
    expect(legacyUi.btn('on')).toBe(buttonCls({ variant: 'secondary', size: 'md', pressed: true }))
    expect(legacyUi.mapBtn).toBe(iconButtonCls({ variant: 'map', size: 'lg' }))
    expect(legacyUi.input).toBe(fieldCls({ size: 'md' }))
    expect(legacyUi.inputSm).toBe(fieldCls({ size: 'sm' }))
    expect(legacyUi.select).toContain(fieldCls({ size: 'md' }))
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

  it('StatusBadge memakai label Indonesia dengan pil netral + titik warna (tanpa latar penuh berwarna)', () => {
    const src = readFileSync(new URL('../src/components/ui/StatusBadge.tsx', import.meta.url), 'utf8')
    for (const label of ['Normal', 'Mati', 'Peringatan', 'Tak diketahui', 'Pemeliharaan']) {
      expect(src).toContain(`'${label}'`)
    }
    expect(src).toContain('bg-(--color-surface-2)')
    expect(src).toContain('<Dot')
    expect(src).toContain('rounded-full')
    expect(src).not.toMatch(/surface-(?:success|warning|error)\)|-fill\)/)
  })

  it('src/components/ui/index.ts mengekspor seluruh primitif inti Fase 4', () => {
    const indexSrc = readFileSync(new URL('../src/components/ui/index.ts', import.meta.url), 'utf8')
    for (const sym of [
      'Button', 'IconButton', 'buttonCls', 'iconButtonCls',
      'Segmented', 'Tabs', 'TabPanel',
      'Badge', 'StatusBadge',
      'Field', 'Input', 'SearchInput', 'Select', 'Checkbox', 'fieldCls',
      'Dialog', 'Drawer', 'InlineConfirm',
      'EmptyState', 'ErrorState',
      'Toaster', 'toast', 'Skeleton', 'ConnectionStatus',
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

  it('EmptyState tanpa garis tepi dengan ikon garis tipis; Skeleton memakai surface-2', () => {
    const empty = readFileSync(new URL('../src/components/ui/EmptyState.tsx', import.meta.url), 'utf8')
    expect(empty).not.toMatch(/\bborder\b/)
    expect(empty).toContain('[&_svg]:[stroke-width:1.5]')
    const skel = readFileSync(new URL('../src/components/ui/Skeleton.tsx', import.meta.url), 'utf8')
    expect(skel).toContain('bg-(--color-surface-2)')
  })

  it('InlineConfirm merender tombol kontrol saat diam dan konfirmasi inline dengan aria-live="polite" saat terbuka', () => {
    const idle = html(createElement(InlineConfirm, {
      label: 'Hapus denah',
      question: 'Hapus denah latar?',
      body: 'Ruangan tetap aman.',
      confirmText: 'Hapus',
      danger: true,
      onConfirm: () => {},
    }))
    expect(idle).toContain('rounded-ctl')
    expect(idle).toContain('>Hapus denah<')
    expect(idle).not.toContain('Hapus denah latar?')

    const openDanger = html(createElement(InlineConfirm, {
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
    expect(openDanger).toContain('bg-(--color-error-fill)')
    expect(openDanger).toContain('>Hapus<')
    expect(openDanger).toContain('>Batal<')

    const openNormal = html(createElement(InlineConfirm, {
      open: true,
      question: 'Terapkan perubahan?',
      confirmText: 'Terapkan',
      onConfirm: () => {},
    }))
    expect(openNormal).toContain('bg-(--color-surface)')
    expect(openNormal).toContain('bg-(--color-accent-fill)')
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
