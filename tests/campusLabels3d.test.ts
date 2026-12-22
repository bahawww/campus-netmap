/** @jest-environment @happy-dom/jest-environment */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CAMPUS_LABELS_LAYER_ID,
  CHIP_H,
  CHIP_Z_OFFSET,
  STEM_PX,
  STEM_STEP,
  campusLabelFromMass,
  chipBox,
  chipClasses,
  chipView,
  chipWidth,
  chipZ,
  createCampusLabelsLayer,
  makeChipEl,
  placeChips,
  type CampusLabelSource,
} from '../src/components/campusLabels3d'
import type { MassBuilding } from '../src/components/massing3d'
import { MAP } from '../src/mapPalette'
import type { StatusCount } from '../src/twinLevel'

const cnt = (p: Partial<StatusCount>): StatusCount => {
  const c = { ok: 0, warn: 0, down: 0, offline: 0, ...p }
  return { total: c.ok + c.warn + c.down + c.offline, ...c }
}

describe('isi chip gedung', () => {
  it('teks dan kelas nada per status', () => {
    const down = chipView({ code: 'SB', count: cnt({ ok: 4, down: 1 }) })
    expect(down).toMatchObject({ code: 'SB', words: '1 mati', tone: 'down', className: 'cl3-chip cl3-tone-down', rank: 0 })
    const warn = chipView({ code: 'LTT', count: cnt({ ok: 2, warn: 1 }) })
    expect(warn).toMatchObject({ words: '1 peringatan', tone: 'warn', className: 'cl3-chip cl3-tone-warn', rank: 1 })
    const ok = chipView({ code: 'GKS', count: cnt({ ok: 5 }) })
    expect(ok).toMatchObject({ words: '5', tone: 'ok', className: 'cl3-chip cl3-tone-ok', rank: 3 })
    const off = chipView({ code: 'MST', count: cnt({ offline: 3 }) })
    expect(off).toMatchObject({ words: '3 terputus', tone: 'offline', className: 'cl3-chip cl3-tone-offline', rank: 2 })
    const empty = chipView({ code: 'KTN', count: cnt({}) })
    expect(empty).toMatchObject({ words: '', tone: 'empty', rank: 4 })
  })

  it('label aksesibel dari buildingChipLabel', () => {
    expect(chipView({ code: 'SB', count: cnt({ ok: 4, down: 1 }) }).ariaLabel).toBe('SB, 1 mati')
    expect(chipView({ code: 'GKS', count: cnt({ ok: 5 }) }).ariaLabel).toBe('GKS, normal, 5 perangkat')
    expect(chipView({ code: 'KTN', count: cnt({}) }).ariaLabel).toBe('KTN, tanpa perangkat')
  })

  it('chip terpilih memakai kelas cl3-selected dan prioritas tertinggi', () => {
    expect(chipClasses('ok', true)).toBe('cl3-chip cl3-tone-ok cl3-selected')
    const v = chipView({ code: 'GKS', count: cnt({ ok: 5 }) }, true)
    expect(v.className).toContain('cl3-selected')
    expect(v.rank).toBe(-1)
  })

  it('tinggi jangkar di atas atap, aman untuk nilai tidak sah', () => {
    expect(chipZ(18)).toBe(18 + CHIP_Z_OFFSET)
    expect(chipZ(-3)).toBe(CHIP_Z_OFFSET)
    expect(chipZ(Number.NaN)).toBe(CHIP_Z_OFFSET)
  })

  it('lebar chip bertambah dengan teks', () => {
    expect(chipWidth('SB', '1 mati')).toBeGreaterThan(chipWidth('SB', ''))
    expect(chipWidth('LTT', '1 peringatan')).toBeGreaterThan(chipWidth('SB', '1 mati'))
  })
})

describe('tabrakan chip', () => {
  it('kotak chip berada di atas titik jangkar sejauh batang', () => {
    expect(chipBox(100, 200, 60, STEM_PX)).toEqual([70, 200 - STEM_PX - CHIP_H, 130, 200 - STEM_PX])
  })

  it('chip berjauhan memakai batang bawaan', () => {
    const r = placeChips([
      { id: 'a', x: 100, y: 300, w: 60, rank: 3 },
      { id: 'b', x: 400, y: 300, w: 60, rank: 3 },
    ])
    expect(r.get('a')).toBe(STEM_PX)
    expect(r.get('b')).toBe(STEM_PX)
  })

  it('status terburuk menang, chip lain digeser naik lalu disembunyikan', () => {
    const r = placeChips([
      { id: 'ok', x: 100, y: 300, w: 60, rank: 3 },
      { id: 'down', x: 110, y: 300, w: 60, rank: 0 },
      { id: 'warn', x: 105, y: 300, w: 60, rank: 1 },
      { id: 'ok2', x: 100, y: 300, w: 60, rank: 3 },
    ])
    expect(r.get('down')).toBe(STEM_PX)
    expect(r.get('warn')).toBe(STEM_PX + STEM_STEP)
    expect(r.get('ok')).toBe(STEM_PX + 2 * STEM_STEP)
    expect(r.get('ok2')).toBeNull()
  })

  it('chip terpilih (rank -1) menang atas chip mati', () => {
    const r = placeChips([
      { id: 'down', x: 100, y: 300, w: 60, rank: 0 },
      { id: 'sel', x: 100, y: 300, w: 60, rank: -1 },
    ])
    expect(r.get('sel')).toBe(STEM_PX)
    expect(r.get('down')).toBe(STEM_PX + STEM_STEP)
  })
})

describe('elemen chip', () => {
  const v = chipView({ code: 'SB', count: cnt({ ok: 4, down: 1 }) })

  it('tombol dengan titik, kode, kata, dan aria-label', () => {
    const { root, btn } = makeChipEl('b1', v, () => null)
    expect(root.className).toBe('cl3-anchor')
    expect(root.querySelector('.cl3-stem')).not.toBeNull()
    expect(btn.tagName).toBe('BUTTON')
    expect(btn.type).toBe('button')
    expect(btn.getAttribute('aria-label')).toBe('SB, 1 mati')
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    expect(btn.querySelector('.cl3-dot')?.getAttribute('aria-hidden')).toBe('true')
    expect(btn.querySelector('.cl3-code')?.textContent).toBe('SB')
    expect(btn.querySelector('.cl3-words')?.textContent).toBe('1 mati')
    expect(btn.textContent).toBe('SB1 mati') // titik status = span bergaya, bukan glyph teks
  })

  it('klik pilih, klik ganda dan Enter masuk, event tidak diteruskan ke peta', () => {
    const onSelect = jest.fn()
    const onEnter = jest.fn()
    const { root, btn } = makeChipEl('b1', v, () => ({ onSelect, onEnter }))
    const parent = document.createElement('div')
    parent.appendChild(root)
    const bubbled = jest.fn()
    for (const t of ['click', 'dblclick', 'keydown', 'pointerdown']) parent.addEventListener(t, bubbled)
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onSelect).toHaveBeenCalledWith('b1')
    const dbl = new MouseEvent('dblclick', { bubbles: true, cancelable: true })
    btn.dispatchEvent(dbl)
    expect(onEnter).toHaveBeenCalledWith('b1')
    expect(dbl.defaultPrevented).toBe(true)
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    btn.dispatchEvent(enter)
    expect(onEnter).toHaveBeenCalledTimes(2)
    expect(enter.defaultPrevented).toBe(true)
    btn.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }))
    expect(onEnter).toHaveBeenCalledTimes(2) // spasi = klik bawaan tombol (onSelect), bukan masuk
    btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(bubbled).toHaveBeenCalledTimes(1) // hanya keydown spasi yang lolos
  })
})

describe('layer chip kampus', () => {
  const items: CampusLabelSource[] = [
    { id: 'sb', code: 'SB', pt: [110.4346, -7.0526], topM: 16, count: cnt({ ok: 4, down: 1 }) },
    { id: 'gks', code: 'GKS', pt: [110.4352, -7.0531], topM: 12, count: cnt({ ok: 5 }) },
  ]
  const setup = () => {
    const container = document.createElement('div')
    const canvasContainer = document.createElement('div')
    container.appendChild(canvasContainer)
    document.body.appendChild(container)
    const canvas = { clientWidth: 800, clientHeight: 600 }
    const repaint = jest.fn()
    const map = {
      getContainer: () => container,
      getCanvasContainer: () => canvasContainer,
      getCanvas: () => canvas,
      getZoom: () => 17,
      on: jest.fn(),
      off: jest.fn(),
      triggerRepaint: repaint,
    }
    const layer = createCampusLabelsLayer()
    layer.onAdd!(map as never, {} as never)
    // matriks utama identitas: posisi lokal + titik asal Mercator, masih di dalam NDC
    const args = { defaultProjectionData: { mainMatrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } }
    const render = () => (layer.render as (gl: unknown, a: unknown) => void)(null, args)
    return { container, layer, render, repaint }
  }
  afterEach(() => { document.body.innerHTML = '' })

  it('memasang tombol chip, memilih, menyembunyikan, dan memanggil handler', () => {
    const { container, layer, render } = setup()
    expect(layer.id).toBe(CAMPUS_LABELS_LAYER_ID)
    const onSelect = jest.fn()
    const onEnter = jest.fn()
    layer.setHandlers({ onSelect, onEnter })
    layer.setItems(items, MAP.light)
    render()
    const host = container.querySelector('.cl3-layer') as HTMLElement
    expect(host.style.getPropertyValue('--cl3-select')).toBe(MAP.light.sig.select)
    const btns = [...container.querySelectorAll('button.cl3-chip')] as HTMLButtonElement[]
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['SB, 1 mati', 'GKS, normal, 5 perangkat'])
    btns[1].click()
    expect(onSelect).toHaveBeenCalledWith('gks')
    btns[0].dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
    expect(onEnter).toHaveBeenCalledWith('sb')

    layer.setSelected('gks')
    render()
    const gks = container.querySelector('[data-id="gks"] button') as HTMLButtonElement
    expect(gks.classList.contains('cl3-selected')).toBe(true)
    expect(gks.getAttribute('aria-pressed')).toBe('true')

    layer.setVisible(false)
    render()
    expect(host.style.display).toBe('none')
    layer.setVisible(true)
    render()
    expect(host.style.display).toBe('')
  })

  it('chip bertabrakan: status terburuk tetap, chip lain digeser naik', () => {
    const { container, layer, render } = setup()
    // matriks identitas: semua titik berdekatan jatuh ke piksel yang hampir sama, jadi chip bertabrakan
    layer.setItems(items, MAP.light)
    render()
    const sb = container.querySelector('[data-id="sb"]') as HTMLElement
    const gks = container.querySelector('[data-id="gks"]') as HTMLElement
    expect(sb.style.getPropertyValue('--cl3-stem')).toBe('')
    expect(gks.style.getPropertyValue('--cl3-stem')).toBe(`${STEM_PX + STEM_STEP}px`)
  })

  it('setItems memperbarui isi dan membuang gedung yang hilang', () => {
    const { container, layer, render } = setup()
    layer.setItems(items, MAP.light)
    render()
    layer.setItems([{ ...items[0], count: cnt({ ok: 4, warn: 2 }) }], MAP.dark)
    render()
    const btns = container.querySelectorAll('button.cl3-chip')
    expect(btns).toHaveLength(1)
    expect(btns[0].className).toBe('cl3-chip cl3-tone-warn')
    expect(btns[0].querySelector('.cl3-words')?.textContent).toBe('2 peringatan')
    layer.onRemove!({} as never, {} as never)
    expect(container.querySelector('.cl3-layer')).toBeNull()
  })
})

describe('sumber chip dari massing', () => {
  it('pusat atap di dalam denah dan tinggi = tinggi massing', () => {
    const ring: [number, number][] = [[110.434, -7.052], [110.4344, -7.052], [110.4344, -7.0524], [110.434, -7.0524], [110.434, -7.052]]
    const b: MassBuilding = {
      id: 'sb',
      mass: { type: 'Feature', properties: { id: 'sb', level: 0, kind: 'mass', z0: 0, off: 0, offTop: 0, fh: 14 }, geometry: { type: 'Polygon', coordinates: [ring] } },
      floorZ0: [0, 4, 8],
    }
    const s = campusLabelFromMass(b, 'SB', cnt({ ok: 2 }))!
    expect(s.id).toBe('sb')
    expect(s.topM).toBe(14)
    expect(s.pt[0]).toBeCloseTo(110.4342, 6)
    expect(s.pt[1]).toBeCloseTo(-7.0522, 6)
  })
})

describe('penjaga gaya', () => {
  const src = readFileSync('src/components/campusLabels3d.ts', 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')
  it('tanpa literal warna hex/rgb di .ts', () => {
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/)
  })
  it('tanpa titik tengah sebagai teks', () => {
    expect(src).not.toMatch(/[·•●]|\\u00b7|\\u2022|\\u25cf/)
  })
  it('kelas cl3-* yang dipakai punya aturan CSS di app/globals.css', () => {
    const css = readFileSync('app/globals.css', 'utf8')
    for (const k of ['cl3-layer', 'cl3-anchor', 'cl3-stem', 'cl3-chip', 'cl3-selected', 'cl3-dot', 'cl3-code', 'cl3-words', 'cl3-tone-down', 'cl3-tone-warn', 'cl3-tone-offline', 'cl3-tone-empty']) {
      expect(css).toContain(`.${k}`)
    }
  })
})

describe('area klik chip (regresi: klik MST masuk ke LTT)', () => {
  it('area sentuh ekstra .cl3-chip::after hanya di pointer: coarse, tidak menimpa balok tetangga di desktop', () => {
    const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8')
    const rules = css.split('\n').filter((l) => l.includes('.cl3-chip::after'))
    expect(rules.length).toBeGreaterThan(0)
    for (const r of rules) expect(r, r).toContain('@media (pointer: coarse)')
  })
})
