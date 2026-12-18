// @vitest-environment happy-dom
// Fitur syslog dan menu Log dihapus (permintaan pemilik 2026-12-15); /log lama dialihkan ke Ringkasan.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Shell } = await import('../src/shell/Shell')
const { BottomNav, subGroupFor } = await import('../src/shell/BottomNav')
const { useRoute } = await import('../src/router')
const { LEGACY_REDIRECTS } = await import('../next.config')
const root = join(__dirname, '..')
const read = (rel: string) => readFileSync(join(root, rel), 'utf8')

afterEach(() => { cleanup(); useRoute.setState({ path: '/' }) })

describe('Syslog dan menu Log dihapus', () => {
  it('sidebar dan navbar ponsel tanpa tautan ke /log', () => {
    sessionStorage.setItem('fw.rail.narrow', '0')
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    render(<BottomNav />)
    expect(screen.getAllByRole('link').filter((a) => a.getAttribute('href') === '/log')).toEqual([])
    expect(subGroupFor('/alarm')).toBeUndefined()
    expect(subGroupFor('/log')).toBeUndefined()
    sessionStorage.removeItem('fw.rail.narrow')
  })

  it('halaman, server, Ctrl K, dan plugin tanpa syslog atau /log; rute lama dialihkan ke Ringkasan', () => {
    expect(existsSync(join(root, 'src/screens/Logs.tsx'))).toBe(false)
    expect(existsSync(join(root, 'server/logs.ts'))).toBe(false)
    for (const f of ['src/components/CommandPalette.tsx', 'src/shell/Shell.tsx', 'src/shell/BottomNav.tsx']) {
      expect(read(f), f).not.toContain("'/log'")
    }
    expect(read('server/plugins.ts')).not.toContain('./logs.ts')
    expect(read('server/monitor.ts')).not.toContain('pruneLogs')
    // Rute: tidak ada halaman Log di app/(shell) atau tabel rute; /log dialihkan oleh next.config.ts redirects()
    expect(existsSync(join(root, 'app/(shell)/log'))).toBe(false)
    for (const f of ['src/routes/screens.tsx', 'src/routes/routes.tsx', 'src/routes/table.ts']) expect(read(f), f).not.toMatch(/screens\/Logs|'\/log'/)
    expect(LEGACY_REDIRECTS).toContainEqual({ source: '/log', destination: '/', permanent: false })
  })
})
