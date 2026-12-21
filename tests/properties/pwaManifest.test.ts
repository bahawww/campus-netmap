import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('PWA manifest and service worker basics', () => {
  const root = resolve(process.cwd())

  it('manifest.json is valid JSON with expected fields', () => {
    const p = resolve(root, 'public/manifest.json')
    expect(existsSync(p)).toBe(true)
    const m = JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>
    expect(m.name).toBe('Campus NetMap')
    expect(m.start_url).toBe('/digital-twin')
    expect(m.display).toBe('standalone')
    expect(Array.isArray(m.icons) && m.icons.length > 0).toBe(true)
  })

  it('sw.js bypasses API, collab, and MCP routes', () => {
    const sw = readFileSync(resolve(root, 'public/sw.js'), 'utf8')
    expect(sw).toContain("'/api/'")
    expect(sw).toContain("'/collab'")
    expect(sw).toContain("'/mcp'")
    expect(sw).toContain("caches.match('/digital-twin')")
  })

  it('layout.tsx links manifest.json', () => {
    const layout = readFileSync(resolve(root, 'app/layout.tsx'), 'utf8')
    expect(layout).toContain("manifest: '/manifest.json'")
  })
})
