import { readFileSync } from 'node:fs'

const ov = readFileSync(new URL('../src/screens/Overview.tsx', import.meta.url), 'utf8')

describe('Overview SLA target', () => {
  it('tidak mengunduh laporan /api/sla hanya untuk angka target', () => {
    expect(ov).not.toContain('/api/sla')
    expect(ov).toMatch(/\/api\/site|\/api\/sla\/target/)
    expect(ov).toContain('slaTarget')
  })
})
