import { readFileSync } from 'node:fs'
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

const TARGETS = [
  'src/screens/Alarms.tsx',
  'src/screens/AlarmSplit.tsx',
  'src/screens/Monitoring.tsx',
  'src/screens/monitoringUi.tsx',
  'src/screens/monitoringData.ts',
  'src/formwork/AreaChart.tsx',
] as const

const FORBIDDEN: ReadonlyArray<[string, RegExp]> = [
  ['kelas palet Tailwind mentah', /\b(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|primary)-\d{2,3}\b/],
  ['kelas warna bernama white/black', /\b(?:bg|text|border|ring|backdrop:bg)-(?:white|black)(?:\/\d+)?\b/],
  ['token lama var(--status-*)', /var\(--status-/],
  ['token lama dash-*', /\bdash-/],
  ['literal warna hex/rgb/hsl', /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsl\(/],
  ['kelas slop (backdrop-blur/rounded-2xl/shadow-xs/shadow-2xl/transition-all)', /\b(?:backdrop-blur|rounded-2xl|shadow-xs|shadow-2xl|transition-all)\b/],
  ['em-dash pada salinan UI', /\u2014/],
]

describe('pagar kebersihan Fase 6b (Alarm, Pemantauan, AreaChart)', () => {
  it('bebas token/warna terlarang dan kelas slop di seluruh file Fase 6b', () => {
    const hits: string[] = []
    for (const file of TARGETS) {
      const src = read(file).replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
      for (const [label, re] of FORBIDDEN) {
        const m = re.exec(src)
        if (m) hits.push(`${file}: ${label} (${m[0]})`)
      }
    }
    expect(hits).toEqual([])
  })

  it('setiap halaman 6b memiliki heading <h1> dan state URL lewat useQueryState', () => {
    for (const file of ['src/screens/Alarms.tsx', 'src/screens/Monitoring.tsx'] as const) {
      const src = read(file)
      expect(src, `${file} wajib memiliki <h1> (langsung atau lewat PageHeader)`).toMatch(/<h1\b|<PageHeader\b/)
      expect(src, `${file} wajib memakai useQueryState`).toContain('useQueryState')
    }
  })

  // Redesain 18 Des: tampilan Aktif/Riwayat/Pemeliharaan = SegmentedControl, gedung dan status = DropdownMenu.
  // Putaran 2: filter tingkat = LevelChip (chip kapsul bergaris dengan titik dan jumlah, mockup Alarm), bukan ToggleButton ghost tanpa garis.
  it('Alarms.tsx memakai SegmentedControl/LevelChip/DropdownMenu/Table src/ui, hapus seketika dengan Urungkan (tanpa dialog), dan Selector/DateTimeInput di form', () => {
    const src = read('src/screens/Alarms.tsx')
    expect(src).toContain('<SegmentedControl label="Tampilan alarm"')
    expect(src).toContain("useQueryState<AlarmTab>('tab', 'aktif'")
    expect(src).toContain("useQueryState<LevelFilter>('level', 'semua'")
    expect(src).toContain("useQueryState<TriageFilter>('status', 'semua'")
    expect(src).toContain('<LevelChip')
    expect(src).not.toContain('<ToggleButton') // chip tingkat wajib bergaris (mockup); ToggleButton ghost tidak bergaris
    expect(src).toContain('<DropdownMenu')
    expect(src).toContain('<TextInput')
    expect(src).toContain('<Selector')
    expect(src).toContain('<DateTimeInput')
    expect(src).not.toContain('<AlertDialog') // hapus optimistic: Urungkan di toast menggantikan dialog konfirmasi
    expect(src).not.toContain('confirmDialog(')
    expect(src).not.toMatch(/\bwindow\.confirm\s*\(|\bconfirm\s*\(/)
    expect(src).toContain('<Table')
    expect(src).toContain('<StatusDot')
    expect(src).toContain('<EmptyState')
    expect(src).toContain('<Notice')
    expect(src).toContain("maintenance: 'Pemeliharaan'")
    expect(src).not.toMatch(/\bAck\b|label="Maintenance"/)
  })

  it('Monitoring.tsx dibangun ulang di atas AreaChart dan primitif bersama tanpa HourChart/konstanta lokal', () => {
    const src = read('src/screens/Monitoring.tsx')
    expect(src).toContain('<AreaChart')
    // Pita KPI 5 angka dengan sparkline (mockup hi-fi Pemantauan 18 Des) lewat KpiBand milik halaman ini
    expect(src).toContain('<KpiBand')
    expect(src).not.toContain('<StatStrip')
    expect(src).toContain('<SegmentedControl')
    expect(src).toContain('<StatusText')
    expect(src).toContain('<Table')
    expect(src).toContain('Ketersediaan')
    expect(src).not.toMatch(/\bAvailability\b/)
    expect(src).toContain('<MonitoringSkeleton')
    expect(src).not.toContain('HourChart')
    expect(src).not.toContain('HEALTH_CLS')
    expect(src).not.toContain('SEV_CLS')
    expect(src).not.toContain('btnOutline')
    // Mockup 18 Des: kartu Ketersediaan per gedung tanpa kaki "Tabel perangkat"; nama gedung membuka fokus area di Digital twin
    expect(src).toContain('/digital-twin?b=')
    expect(src).toContain('href="/alarm"')
  })

  it('AreaChart.tsx mendukung celah null, 5 seri dengan pola garis wajib, dan gradien area seragam', () => {
    const src = read('src/formwork/AreaChart.tsx')
    expect(src).toContain('number | null')
    expect(src).toContain('var(--color-chart-1)')
    expect(src).toContain('var(--color-chart-2)')
    expect(src).toContain('var(--color-chart-3)')
    expect(src).toContain('var(--color-chart-4)')
    expect(src).toContain('var(--color-chart-5)')
    for (const pat of ["'4 2'", "'1 2'", "'6 2 2 2'", "'2 4'"]) {
      expect(src).toContain(pat)
    }
    expect(src).toContain("from 'recharts'")
    expect(src).toContain('linearGradient') // satu path Area bercelah, jadi gradien bounding box tetap seragam
    expect(src).not.toContain('outline-none')
  })
})
