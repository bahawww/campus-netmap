// Rute App Router (Fase 3 putaran 2): tabel rute src/routes/table.ts sama dengan pencocokan jalur router lama (src/App.tsx),
// tiap rute punya halaman di app/(shell), dan tautan lama dialihkan lewat redirects() di next.config.ts.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LEGACY_REDIRECTS } from '../next.config'
import { ROUTES, resolveRoute } from '../src/routes/table'

const root = join(import.meta.dirname, '..')

describe('tabel rute', () => {
  it('jalur puncak dan detail satu segmen cocok, id didekode seperti dulu (decodeURIComponent, termasuk %2E dan %2F)', () => {
    expect(resolveRoute('/')).toEqual({ name: 'overview' })
    expect(resolveRoute('/digital-twin')).toEqual({ name: 'twin' })
    expect(resolveRoute('/akun')).toEqual({ name: 'account' })
    expect(resolveRoute('/pemantauan')).toEqual({ name: 'monitoring' })
    expect(resolveRoute('/perangkat')).toEqual({ name: 'devices' })
    expect(resolveRoute('/perangkat/')).toEqual({ name: 'devices' })
    expect(resolveRoute('/perangkat/AP-1')).toEqual({ name: 'devices', id: 'AP-1' })
    expect(resolveRoute('/akses/rina%2Eprasetyo')).toEqual({ name: 'access', id: 'rina.prasetyo' })
    expect(resolveRoute('/alarm/218')).toEqual({ name: 'alarms', id: '218' })
    expect(resolveRoute('/laporan/gedung%20a%2Fb')).toEqual({ name: 'reports', id: 'gedung a/b' })
  })
  it('segmen tambahan lebih dari satu, detail pada rute tanpa detail, dan jalur asing: tidak ditemukan', () => {
    for (const p of ['/perangkat/a/b', '/alarm/1/2', '/akun/x', '/digital-twin/x', '/pemantauan/x', '/nope', '/perangkatx', '/log', '/anomali', '/d/AP-1']) {
      expect(resolveRoute(p), p).toBeNull()
    }
  })
  it('tiap rute punya halaman di app/(shell); rute detail memakai [[...param]] dengan halaman di layout segmen', () => {
    for (const r of Object.values(ROUTES)) {
      const dir = join(root, 'app/(shell)', r.base)
      if (!r.detail) { expect(existsSync(join(dir, 'page.tsx')), r.base).toBe(true); continue }
      expect(readFileSync(join(dir, 'layout.tsx'), 'utf8'), r.base).toMatch(/Route \/>/)
      const params = ['id', 'user', 'building'].filter((p) => existsSync(join(dir, `[[...${p}]]`, 'page.tsx')))
      expect(params, r.base).toHaveLength(1)
    }
    expect(readFileSync(join(root, 'app/(shell)/layout.tsx'), 'utf8')).toContain("export const dynamic = 'force-dynamic'")
    expect(existsSync(join(root, 'app/not-found.tsx'))).toBe(true)
    expect(existsSync(join(root, 'app/[[...slug]]'))).toBe(false)
    expect(existsSync(join(root, 'src/App.tsx'))).toBe(false)
  })
})

describe('tautan lama di next.config.ts redirects()', () => {
  it('/d/:id ke peta penuh, /anomali ke Digital twin, /log ke Ringkasan, semuanya sementara (307)', () => {
    expect(LEGACY_REDIRECTS).toEqual([
      { source: '/d/:id', destination: '/digital-twin?node=:id', permanent: false },
      { source: '/anomali', destination: '/digital-twin', permanent: false },
      { source: '/log', destination: '/', permanent: false },
    ])
  })
})
