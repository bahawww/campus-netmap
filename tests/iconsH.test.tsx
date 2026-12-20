/** @jest-environment @happy-dom/jest-environment */
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import DeviceIcon from '../src/components/DeviceIcon'
import { DeviceStatus } from '../src/components/DeviceStatus'
import { STATUS_TONES, StatusIcon } from '../src/components/StatusIcon'

const paths = (html: string) => [...html.matchAll(/<(?:path|circle|rect)[^>]*>/g)].map((m) => m[0]).join('')

describe('Ikon H', () => {
  it('lima glif perangkat: wadah berbeda, masing-masing berisi piktogram', () => {
    const types = ['router', 'switch', 'ap', 'server', 'firewall']
    const drawn = types.map((t) => paths(renderToStaticMarkup(<DeviceIcon type={t} />)))
    expect(new Set(drawn).size).toBe(5)
    for (const t of types) expect(renderToStaticMarkup(<DeviceIcon type={t} />)).toContain('data-pictogram')
  })

  it('status dibedakan oleh bentuk, bukan hanya warna: centang, segitiga, oktagon, garis miring', () => {
    expect(STATUS_TONES).toEqual({ up: 'check', warning: 'triangle', down: 'octagon', unknown: 'slash' })
    const drawn = Object.keys(STATUS_TONES).map((t) => paths(renderToStaticMarkup(<StatusIcon tone={t as keyof typeof STATUS_TONES} />)))
    expect(new Set(drawn).size).toBe(4)
  })

  // Aturan berubah (kritik desain maksimal): status = titik + kata di semua permukaan; ikon bentuk hanya lencana sudut node
  it('DeviceStatus memakai titik plus teks', () => {
    const html = renderToStaticMarkup(<DeviceStatus tone="down" />)
    expect(html).not.toContain('data-shape=')
    expect(html).toContain('Mati')
  })

  it('Tabler dipakai dengan stroke 1,65 (tanpa Lucide)', () => {
    const css = readFileSync('src/index.css', 'utf8')
    expect(css).toMatch(/\.tabler-icon\s*\{\s*stroke-width:\s*1\.65/)
    expect(css).not.toContain('.lucide')
  })
})
