import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

const editorDir = new URL('../src/components/editor/', import.meta.url)
const editorSubFiles = readdirSync(editorDir)
  .filter((f) => f.endsWith('.ts') || f.endsWith('.tsx'))
  .map((f) => `src/components/editor/${f}`)

const PHASE7_FILES = [
  'src/pages/DigitalTwin.tsx',
  'src/components/EditorPanel.tsx',
  'src/components/Toolbar.tsx',
  'src/components/Hud.tsx',
  'src/components/FloorSwitcher.tsx',
  'src/components/ReplayBar.tsx',
  'src/components/DevicePanel.tsx',
  'src/components/DeviceDetail.tsx',
  'src/components/Insights.tsx',
  'src/components/PlanPanel.tsx',
  'src/components/HistoryPanel.tsx',
  'src/components/PortGrid.tsx',
  'src/components/inspectors.tsx',
  ...editorSubFiles,
]

describe('kontrak Fase 7: layar peta & editor', () => {
  it('EditorPanel memisahkan tombol "Selesai" dari "Urungkan semua" dan tidak memakai label "Batal edit"', () => {
    const src = read('src/components/EditorPanel.tsx')
    const menu = read('src/components/ui/Menu.tsx')
    expect(src).toMatch(/>\s*Selesai\s*</)
    expect(src).toContain('Urungkan semua')
    expect(src).not.toContain('Batal edit')
    expect(src).toContain('<Menu')
    expect(menu).toContain('aria-haspopup="menu"')
  })

  it('EditorPanel memiliki status sinkron tiga keadaan (Offline, Tersimpan, Menyambung)', () => {
    const src = read('src/components/EditorPanel.tsx')
    expect(src).toContain("'Offline'")
    expect(src).toContain("'Tersimpan'")
    expect(src).toContain("'Menyambung'")
  })

  it('notifikasi editor (ed.notice) hanya punya satu slot di Hud, tidak ganda di EditorPanel', () => {
    const hud = read('src/components/Hud.tsx')
    const panel = read('src/components/EditorPanel.tsx')
    expect(hud).toContain('ed.notice')
    expect(hud).toContain('role="status"')
    expect(panel).not.toContain('ed.notice')
  })

  it('beforeunload pada editor/ctx.ts memeriksa perubahan tertunda (hasUnsynced), bukan canUndo', () => {
    const ctx = read('src/components/editor/ctx.ts')
    expect(ctx).toContain('hasUnsynced')
    expect(ctx).toContain("ydoc.on('update'")
    expect(ctx).toContain("window.addEventListener('beforeunload', warn)")
    const warnBlock = ctx.slice(ctx.indexOf('const warn ='), ctx.indexOf("window.addEventListener('beforeunload'"))
    expect(warnBlock).toContain('hasUnsynced')
    expect(warnBlock).not.toContain('canUndo')
    expect(warnBlock).not.toContain('past')
  })

  it('DigitalTwin menyatukan SimPanel, ReplayBar, dan Menonton ke satu dock bawah dan menyediakan menu aksi mobile', () => {
    const twin = read('src/pages/DigitalTwin.tsx')
    expect(twin).toContain('const showBottomDock =')
    expect(twin).toContain('<SimPanel')
    expect(twin).toContain('<ReplayBar')
    expect(twin).toContain('Menonton')
    expect(twin).toContain('mobileActions=')
    expect(twin).toContain('MapActionsMenu')
  })

  it('semua file peta & editor bebas dari backdrop-blur mentah (blur hanya lewat glass), bg-white hardcoded, kelas slop, emoji mata, dan glyph panah', () => {
    const forbidden: ReadonlyArray<[string, RegExp]> = [
      ['backdrop-blur mentah', /\bbackdrop-blur\b/],
      ['bg-white', /\bbg-white\b/],
      ['rounded-2xl / shadow-2xl / transition-all', /\b(?:rounded-2xl|shadow-2xl|transition-all)\b/],
      ['emoji mata', /👁/],
      ['glyph segitiga unicode', /[▾▸]/],
    ]

    const hits: string[] = []
    for (const file of PHASE7_FILES) {
      const src = read(file)
      const codeOnly = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      for (const [label, re] of forbidden) {
        if (re.test(codeOnly)) hits.push(`${file}: ${label}`)
      }
    }
    expect(hits).toEqual([])
  })
})
