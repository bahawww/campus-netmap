import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8')

const TARGETS = [
  'src/pages/Alarms.tsx',
  'src/pages/AlarmSplit.tsx',
  'src/pages/Anomalies.tsx',
  'src/pages/Monitoring.tsx',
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

describe('pagar kebersihan Fase 6b (Alarm, Anomali, Pemantauan, AreaChart)', () => {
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
    for (const file of ['src/pages/Alarms.tsx', 'src/pages/Anomalies.tsx', 'src/pages/Monitoring.tsx'] as const) {
      const src = read(file)
      expect(src, `${file} wajib memiliki <h1> (langsung atau lewat PageHeader)`).toMatch(/<h1\b|<PageHeader\b/)
      expect(src, `${file} wajib memakai useQueryState`).toContain('useQueryState')
    }
  })

  it('Alarms.tsx memakai Astryx TabList/SegmentedControl/Table, hapus seketika dengan Urungkan (tanpa dialog), dan Selector/DateTimeInput di form', () => {
    const src = read('src/pages/Alarms.tsx')
    expect(src).toContain('<TabList')
    expect(src).toContain('<Tab ')
    expect(src).toContain("useQueryState<AlarmTab>('tab', 'aktif'")
    expect(src).toContain('<SegmentedControl')
    expect(src).toContain('<TextInput')
    expect(src).toContain('<Selector')
    expect(src).toContain('<DateTimeInput')
    expect(src).not.toContain('<AlertDialog') // hapus optimistic: Urungkan di toast menggantikan dialog konfirmasi
    expect(src).not.toContain('confirmDialog(')
    expect(src).not.toMatch(/\bwindow\.confirm\s*\(|\bconfirm\s*\(/)
    expect(src).toContain('<Table')
    expect(src).toContain('<StatusDot')
    expect(src).toContain('<EmptyState')
    expect(src).toContain('<Banner')
    expect(src).toContain('<TableSkeleton')
    expect(src).toContain('label="Pemeliharaan"')
    expect(src).not.toMatch(/\bAck\b|label="Maintenance"/)
  })

  it('Anomalies.tsx memakai Astryx Table, StatusDot, TableSkeleton, dan bebas metrik palsu', () => {
    const src = read('src/pages/Anomalies.tsx')
    expect(src).toContain('<Table')
    expect(src).toContain('<StatusDot')
    expect(src).toContain('<EmptyState')
    expect(src).toContain('<Banner')
    expect(src).toContain('<TableSkeleton')
    expect(src).not.toContain('-8 mnt')
  })

  it('Monitoring.tsx dibangun ulang di atas AreaChart dan primitif bersama tanpa HourChart/konstanta lokal', () => {
    const src = read('src/pages/Monitoring.tsx')
    expect(src).toContain('<AreaChart')
    // Stat tiles polos (label, angka, catatan) lewat StatStrip bersama, tanpa sparkline
    expect(src).toContain('<StatStrip')
    expect(src).not.toMatch(/\bspark\s*:/)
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
    expect(src).toContain('href="/perangkat"')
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
