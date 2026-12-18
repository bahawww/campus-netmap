/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
// Halaman, menu, dan tab Anomali dihapus (permintaan pemilik 2026-12-11); /anomali lama dialihkan ke Digital twin.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Shell } = require('../src/shell/Shell')
const { BottomNav, SubSwitch, subGroupFor } = require('../src/shell/BottomNav')
const { useRoute } = require('../src/router')
const { LEGACY_REDIRECTS } = require('../next.config')
const root = join(__dirname, '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8')

afterEach(() => { cleanup(); useRoute.setState({ path: '/' }) })

describe('Anomali tidak ada lagi di UI', () => {
  it('sidebar dan navbar ponsel tanpa tautan ke /anomali', () => {
    sessionStorage.setItem('fw.rail.narrow', '0')
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    render(<BottomNav />)
    expect(screen.getAllByRole('link').filter((a) => a.getAttribute('href') === '/anomali')).toEqual([])
    expect(screen.queryAllByRole('link', { name: /^Anomali/ })).toEqual([])
    sessionStorage.removeItem('fw.rail.narrow')
  })
  it('halaman Alarm di ponsel tidak lagi punya sub-menu Alarm | Anomali', () => {
    expect(subGroupFor('/alarm')).toBeUndefined()
    useRoute.setState({ path: '/alarm' })
    const { container } = render(<SubSwitch inset={false} />)
    expect(container.textContent).not.toContain('Anomali')
  })
  it('halaman dihapus, Ctrl K dan tab Alarm tanpa Anomali, rute lama dialihkan ke Digital twin', () => {
    expect(existsSync(join(root, 'src/screens/Anomalies.tsx'))).toBe(false)
    for (const f of ['src/components/CommandPalette.tsx', 'src/labels.ts', 'src/shell/Shell.tsx', 'src/shell/BottomNav.tsx']) expect(read(f), f).not.toContain("'/anomali'")
    expect(read('src/screens/Alarms.tsx')).not.toMatch(/'anomali'|AnomaliesTab/)
    // Rute: tidak ada halaman Anomali di app/(shell) atau tabel rute; /anomali dialihkan oleh next.config.ts redirects()
    expect(existsSync(join(root, 'app/(shell)/anomali'))).toBe(false)
    for (const f of ['src/routes/screens.tsx', 'src/routes/routes.tsx', 'src/routes/table.ts']) expect(read(f), f).not.toMatch(/screens\/Anomalies|'\/anomali'/)
    expect(LEGACY_REDIRECTS).toContainEqual({ source: '/anomali', destination: '/digital-twin', permanent: false })
  })
})
