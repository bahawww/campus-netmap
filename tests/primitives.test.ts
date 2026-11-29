import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buttonCls, iconButtonCls } from '../src/components/ui/buttonStyles'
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
    expect(cls).toContain('rounded-full') // tombol teks = pil (arah Apple)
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

  it('StatusBadge memakai label Indonesia dan hanya down yang terisi solid (PLAN §4, §10 Q5)', () => {
    const src = readFileSync(new URL('../src/components/ui/StatusBadge.tsx', import.meta.url), 'utf8')
    for (const label of ['Normal', 'Mati', 'Peringatan', 'Tak diketahui', 'Pemeliharaan']) {
      expect(src).toContain(`'${label}'`)
    }
    expect(src).toMatch(/down:\s*'[^']*bg-\(--color-error-fill\)[^']*text-\(--color-on-fill\)/)
    const bgFillMatches = [...src.matchAll(/bg-\(--color-[\w-]+-fill\)/g)].map((m) => m[0])
    expect(bgFillMatches).toEqual(['bg-(--color-error-fill)'])
  })

  it('src/components/ui/index.ts mengekspor seluruh primitif inti Fase 4', () => {
    const indexSrc = readFileSync(new URL('../src/components/ui/index.ts', import.meta.url), 'utf8')
    for (const sym of [
      'Button', 'IconButton', 'buttonCls', 'iconButtonCls',
      'Segmented', 'Tabs', 'TabPanel',
      'Badge', 'StatusBadge',
      'Field', 'Input', 'SearchInput', 'Select', 'Checkbox', 'fieldCls',
      'Dialog', 'Drawer', 'ConfirmHost', 'confirmDialog',
      'EmptyState', 'ErrorState',
      'Toaster', 'toast', 'Skeleton', 'ConnectionStatus',
      'Table', 'TableHead', 'TableBody', 'TableRow', 'TableTh', 'TableTd', 'DataTable',
    ]) {
      expect(indexSrc).toContain(sym)
    }
  })
})
