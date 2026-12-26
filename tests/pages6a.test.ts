import { readFileSync } from 'node:fs'
const PAGES_6A = [
  ['src/screens/Overview.tsx', readFileSync(new URL('../src/screens/Overview.tsx', import.meta.url), 'utf8')],
  ['src/screens/Devices.tsx', readFileSync(new URL('../src/screens/Devices.tsx', import.meta.url), 'utf8')],
  ['src/screens/DeviceDetail.tsx', readFileSync(new URL('../src/screens/DeviceDetail.tsx', import.meta.url), 'utf8')],
  ['src/screens/MapPanel.tsx', readFileSync(new URL('../src/screens/MapPanel.tsx', import.meta.url), 'utf8')],
  ['src/components/SplitPane.tsx', readFileSync(new URL('../src/components/SplitPane.tsx', import.meta.url), 'utf8')],
] as const

const byName = Object.fromEntries(PAGES_6A)

const stripComments = (src: string) =>
  src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')

describe('Fase 6a — pagar anti-slop dan token peran murni', () => {
  const FORBIDDEN: ReadonlyArray<[string, RegExp]> = [
    ['kelas palet Tailwind mentah', /\b(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary)-\d{2,3}\b/],
    ['kelas warna bernama white/black', /\b(?:bg|text|border|ring|backdrop:bg)-(?:white|black)(?:\/\d+)?\b/],
    ['token lama var(--status-*)', /var\(--status-/],
    ['token lama dash-*', /\bdash-/],
    ['warna literal hex/rgb/hsl', /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\(/],
    ['kelas slop (backdrop-blur/rounded-2xl/shadow-xs/shadow-sm/shadow-2xl/transition-all)', /\b(?:backdrop-blur|rounded-2xl|shadow-xs|shadow-sm|shadow-2xl|transition-all)\b/],
    ['emoji/glip status (⚠/👁/▾/▸)', /[⚠👁▾▸]/u],
    ['em-dash di UI', /—/],
  ]

  it('nol kelas terlarang, warna mentah, atau emoji pada keempat file Fase 6a', () => {
    const hits: string[] = []
    for (const [file, src] of PAGES_6A) {
      const codeOnly = stripComments(src)
      for (const [label, re] of FORBIDDEN) {
        const m = re.exec(codeOnly)
        if (m) hits.push(`${file}: ${label} (${m[0]})`)
      }
    }
    expect(hits).toEqual([])
  })

  it('setiap halaman 6a memiliki elemen <h1>', () => {
    for (const file of ['src/screens/Overview.tsx', 'src/screens/Devices.tsx', 'src/screens/DeviceDetail.tsx'] as const) {
      expect(byName[file]).toMatch(/<h[12]\b|<PageHeader\b/)
    }
  })
})

describe('Fase 6a — kontrak fungsional Ringkasan, Perangkat, Detail, dan MapPanel', () => {
  it('Overview memakai primitif UI; rentang waktu di URL kini milik bagian trafik Pemantauan', () => {
    const src = byName['src/screens/Overview.tsx']
    const np = readFileSync(new URL('../src/screens/NetworkPressure.tsx', import.meta.url), 'utf8')
    expect(np).toContain("useQueryState<Range>('rentang', '24h', RANGES)")
    expect(src).not.toContain("import('../report')")
    // Ringkasan redesign 18 Des: banner gangguan, pita KPI, peta mini + kartu "Perlu tindakan" (DashCard = Card src/ui berkepala)
    expect(src).toContain('<DashCard')
    expect(src).toContain('<SummaryRow')
    expect(src).not.toContain('<KpiTiles')
    expect(src).toContain('Perlu perhatian')
    expect(src).not.toContain('variant="hero"')
    expect(src).not.toContain('<StatStrip')
    // L2: error per kartu lewat DataState (F4), tidak ada lagi ErrorState di level halaman
    for (const sym of ['StatusDot', 'Button', 'EmptyState', 'DataState', 'Skeleton']) {
      expect(src).toContain(sym)
    }
  })

  it('Devices menyertakan filter Server dan menyinkronkan semua filter faset ke URL via useQueryState', () => {
    // Label dan nilai jenis ada di model halaman (devicesModel.ts), dipakai Devices.tsx
    const src = byName['src/screens/Devices.tsx'] + readFileSync(new URL('../src/screens/devicesModel.ts', import.meta.url), 'utf8')
    expect(src).toContain("server: 'Server'")
    expect(src).toContain("'router', 'switch', 'ap', 'server'")
    for (const key of ["'status'", "'jenis'", "'gedung'", "'port'", "'q'"]) {
      expect(src).toContain(`useQueryState`)
      expect(src).toContain(key)
    }
    for (const sym of ['DeviceStatus', 'TypeTile', 'TextInput', 'FacetList', 'EmptyState', 'Notice']) {
      expect(src).toContain(sym)
    }
    // Aturan pemilik: filter ponsel menyatu di halaman, tanpa lembar modal ber-scrim
    expect(src).not.toContain('BottomSheet')
  })

  it('Devices dan Alarm berupa panel terbelah: /perangkat/:id dan /alarm/:id membuka halaman yang sama dengan item terpilih', () => {
    // Perangkat: tabel listbox dengan panel detail kanan (desain ulang), tidak lagi SplitPane; navigasi keyboard tetap useSplitNav
    const src = byName['src/screens/Devices.tsx']
    for (const sym of ["role: 'option'", "'aria-selected'", 'useSplitNav', 'ListSkeleton', 'role="listbox"', "bleed=\"split\"", 'devicePath(']) {
      expect(src).toContain(sym)
    }
    // Rute App Router: satu segmen detail opsional, halaman dipasang di layout segmen (tidak remount saat id berganti)
    for (const seg of ['perangkat/[[...id]]', 'alarm/[[...id]]']) {
      expect(readFileSync(new URL(`../app/(shell)/${seg}/page.tsx`, import.meta.url), 'utf8')).toContain('return null')
    }
    const routes = readFileSync(new URL('../src/routes/routes.tsx', import.meta.url), 'utf8')
    expect(routes).toContain('<Devices id={match.id} />')
    expect(routes).toContain('<Alarms id={match.id} />')
    expect(readFileSync(new URL('../app/(shell)/perangkat/layout.tsx', import.meta.url), 'utf8')).toContain('<DevicesRoute />')
    expect(readFileSync(new URL('../app/(shell)/alarm/layout.tsx', import.meta.url), 'utf8')).toContain('<AlarmsRoute />')
    expect(readFileSync(new URL('../src/routes/screens.tsx', import.meta.url), 'utf8')).not.toContain('screens/DeviceDetail')
    const split = readFileSync(new URL('../src/components/SplitPane.tsx', import.meta.url), 'utf8')
    expect(split).toContain('role="option"')
    expect(split).toContain('aria-selected')
    expect(readFileSync(new URL('../src/components/SplitPane.css', import.meta.url), 'utf8')).toContain('content-visibility: auto')
  })

  it('DeviceDetail membersihkan seleksi global useMapStore saat unmount dan memakai primitif UI', () => {
    const src = byName['src/screens/DeviceDetail.tsx']
    expect(src).toContain('selectedId: null')
    expect(src).toContain('inspecting: false')
    for (const sym of ['Table', 'DeviceStatus', 'Button', 'EmptyState', 'Notice', 'Skeleton']) {
      expect(src).toContain(sym)
    }
  })

  it('MapPanel: peta mini statis di atas basemap Digital Twin, dan daftar gedung sebagai jalur papan ketik', () => {
    const src = byName['src/screens/MapPanel.tsx']
    expect(src).not.toContain('<MapView') // peta mini tersendiri; MapView penuh tetap milik /digital-twin
    expect(src).toContain("import '../maplibreWorker'")
    expect(src).toContain('dragPan={false}')
    expect(src).toContain('scrollZoom={false}')
    expect(src).toContain('useBaseStyle(dark)') // basemap sama dengan Digital Twin
    expect(src).toContain('getCanvas().tabIndex = -1')
    expect(src).toContain('aria-label="Daftar gedung"')
    expect(src).toContain('/digital-twin?b=') // pilihan gedung dibaca TwinBody dari ?b=
  })

  it('Overview memuat MapPanel malas dan menaruh peta kampus lebih dulu di DOM (peta = pusat halaman)', () => {
    const src = byName['src/screens/Overview.tsx']
    expect(src).toContain("lazy(() => import('./MapPanel'))")
    expect(src).not.toMatch(/^import .*maplibre|^import .*react-map-gl/m)
    expect(src.indexOf('<MapPanel />')).toBeLessThan(src.indexOf('<AttentionPanel'))
  })
})

describe('Showcase Opsi 0 — kartu polos dan sparkline KPI (keputusan owner 2026-11-30)', () => {
  it('Ringkasan dan Pemantauan memakai Card src/ui lewat Panel, tanpa sparkline di stat tile', () => {
    for (const f of ['Overview', 'Monitoring']) {
      const src = readFileSync(new URL(`../src/screens/${f}.tsx`, import.meta.url), 'utf8')
      // Ringkasan dan Pemantauan tanpa ubin KPI (KpiTiles/KpiBand) maupun StatStrip
      if (f === 'Overview') {
        expect(src, f).not.toContain('<StatStrip')
        expect(src, f).not.toContain('<KpiTiles')
      } else {
        expect(src, f).not.toContain('<StatStrip')
        expect(src, f).not.toContain('<KpiBand')
      }
      expect(src, f).not.toContain('variant="plain"')
    }
    const panel = readFileSync(new URL('../src/components/Panel.tsx', import.meta.url), 'utf8')
    expect(panel).toMatch(/import \{[^}]*\bCard\b[^}]*\} from '\.\.\/ui'/)
  })

  it('kartu di halaman showcase memakai Panel (Card berjudul) atau Card src/ui tanpa variant plain', () => {
    for (const f of ['MapPanel', 'Alarms', 'AlarmSplit', 'DeviceDetail', 'Laporan']) {
      const src = readFileSync(new URL(`../src/screens/${f}.tsx`, import.meta.url), 'utf8')
      const panels = src.match(/<(?:Panel|DashCard)(?=[\s>])/g) ?? []
      const cards = src.match(/<Card(?=[\s>])[^>]*/g) ?? []
      expect(panels.length + cards.length, f).toBeGreaterThan(0)
      // Card src/ui tidak punya varian plain: transparent = kartu polos tanpa latar (Laporan, Access)
      for (const c of cards) expect(c, f).not.toMatch(/variant="plain"/)
    }
  })
})

describe('M6 — perangkat dan rak memakai primitif src/ui', () => {
  const M6 = ['screens/Devices.tsx', 'screens/DeviceDetail.tsx', 'components/RackSection.tsx', 'components/PortGrid.tsx', 'components/RackElevation.tsx'] as const
  const files = Object.fromEntries(M6.map((f) => [f.split('/')[1], stripComments(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'))]))

  it('tidak ada <table> buatan sendiri; tabel port memakai Table src/ui', () => {
    for (const f of Object.keys(files)) expect(files[f], f).not.toMatch(/<table\b|<tr\b|<td\b/)
    expect(files['DeviceDetail.tsx']).toMatch(/import \{[^}]*\bTable\b[^}]*\} from '..\/ui'/)
  })

  it('banner alarm tetap membawa data-pending dan menampilkan alasan gagal inline', () => {
    expect(files['DeviceDetail.tsx']).toContain('data-pending={pend?.status}')
    expect(files['DeviceDetail.tsx']).toContain("failed && <span")
    expect(files['DeviceDetail.tsx']).toContain('pend?.error')
  })

  it('ID dan IP tetap mono; angka tanggal/KPI tidak lagi memakai font-mono', () => {
    expect(files['RackElevation.tsx']).not.toContain('font-mono text-micro tabular-nums')
    expect(files['RackElevation.tsx']).not.toMatch(/font-mono text-micro leading-none/)
    // Desain ulang: IP di tabel memakai Inter dengan angka tabular dan nol bergaris, bukan mono
    expect(files['Devices.tsx']).toContain("{d.ip || 'tanpa IP'}")
    expect(files['Devices.tsx']).toContain("'tabular-nums slashed-zero'")
    expect(files['Devices.tsx']).not.toContain('font-mono')
  })
})
