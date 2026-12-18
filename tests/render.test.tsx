/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import fc from 'fast-check'
// Regresi perbaikan lama yang logikanya ada di komponen (lihat docs/invariants.md, "Regresi dari perbaikan lama").
// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati, store tetap jalan lokal.
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
// MapView menarik maplibre/WebGL; cukup penampung
jest.mock('../src/components/MapView', () => ({ __esModule: true, default: () => null }))
const { useMetrics } = require('../src/metrics/client')
const { useLive } = require('../src/live')
const { useSync } = require('../src/collab')
const { default: Shell } = require('../src/shell/Shell')
const { resetConnectionCheck } = require('../src/connection')
const { default: ContextMenu } = require('../src/components/editor/ContextMenu')
const { useEditor } = require('../src/editorStore')
const { useDataStore } = require('../src/dataStore')
const { useAlarms } = require('../src/alarms')
const { campusBearing } = require('../src/screens/MapPanel')
const { createLabels3dLayer } = require('../src/components/labels3d')
const { useEditorCtx } = require('../src/components/editor/ctx')
const { LOCAL, maps, undoManager, ydoc, provider } = require('../src/collab')
const { AlarmSplit } = require('../src/screens/AlarmSplit')
type Alarm = import('../src/alarms').Alarm

afterEach(cleanup)
// Jest + happy-dom menunggu semua timer jendela selesai saat teardown; loop sambung-ulang y-websocket ke port mati
// tidak pernah berhenti sendiri, jadi hentikan provider setelah semua tes.
afterAll(() => provider.disconnect())

const alarm = (over: Partial<Alarm> = {}): Alarm => ({ id: 7, device: 'sw1', name: 'SW-1', kind: 'down', opened: 1_000, state: 'open', ack_by: null, ack_at: null, resolved_at: null, note: null, suppressed: 0, parent: null, escalations: 0, ...over })
const split = (a: Alarm) => render(
  <AlarmSplit rows={[a]} all={[a]} selectedId={a.id} edit={false} now={5_000} search="" listHeader={null} listState={null} empty={null} loaded onDone={() => {}} onManageMaint={() => {}} onClose={() => {}} />,
)

describe('b8fd241 alarm: angka 0 tidak nyasar di detail', () => {
  it('alarm tidak diredam (suppressed = 0) tidak mencetak "0" di panel detail', () => {
    split(alarm({ suppressed: 0 }))
    const detail = screen.getByLabelText('Detail alarm')
    const w = document.createTreeWalker(detail, NodeFilter.SHOW_TEXT)
    const texts: string[] = []
    for (let n = w.nextNode(); n; n = w.nextNode()) texts.push(n.textContent ?? '')
    expect(texts.filter((t) => t.trim() === '0')).toEqual([]) // `0 && <JSX/>` mencetak teks "0"
    expect(screen.queryByText(/Diredam oleh jendela pemeliharaan/)).toBeNull()
  })
  it('alarm diredam (suppressed = 1) menampilkan pemberitahuan maintenance', () => {
    split(alarm({ suppressed: 1 }))
    expect(screen.getByText(/Diredam oleh jendela pemeliharaan/)).toBeTruthy()
  })
})

describe('caafcfb shell: badge Live mengikuti status sinkron', () => {
  // Sistem desain 01: status ada di kaki sidebar ("Polines · tersinkron 15.05"); label status dibaca dari nama aksesibel
  const visibleText = (el: Element) => {
    const c = el.cloneNode(true) as Element
    c.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove())
    return c.textContent
  }
  const pill = () => /^Status koneksi: ([^,.]+)/.exec(screen.getByRole('button', { name: /Status koneksi/ }).getAttribute('aria-label') ?? '')?.[1]
  const setup = (m: { error?: string }, l: { ok: boolean; enabled: boolean }, sync: 'online' | 'offline') => {
    useMetrics.setState({ error: m.error, summary: { source: 'snmp' } as never })
    useLive.setState({ ...l, stale: false })
    useSync.setState({ status: sync })
    // Sidebar terbuka: kaki selalu menampilkan status (rail hanya saat koneksi bermasalah, mockup twin-light-1440)
    sessionStorage.setItem('fw.rail.narrow', '0')
    localStorage.removeItem('fw.rail')
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    sessionStorage.removeItem('fw.rail.narrow')
  }
  it('semua sehat: Live', () => { setup({}, { ok: true, enabled: true }, 'online'); expect(pill()).toBe('Live') })
  it('metrik gagal: Offline', () => { setup({ error: 'x' }, { ok: true, enabled: true }, 'online'); expect(pill()).toBe('Offline') })
  it('pemantau live mati: Offline; bila saklar live dimatikan tetap Live', () => {
    setup({}, { ok: false, enabled: true }, 'online'); expect(pill()).toBe('Offline')
    cleanup()
    setup({}, { ok: false, enabled: false }, 'online'); expect(pill()).toBe('Live')
  })
  it('kolaborasi terputus: Offline', () => { setup({}, { ok: true, enabled: true }, 'offline'); expect(pill()).toBe('Offline') })
  it('F5: sumber belum diketahui, teks terlihat dan teks pembaca layar sama (Memeriksa)', () => {
    useMetrics.setState({ error: undefined, summary: undefined })
    useLive.setState({ ok: true, enabled: true, stale: false })
    useSync.setState({ status: 'online' })
    resetConnectionCheck()
    sessionStorage.setItem('fw.rail.narrow', '0') // sidebar terbuka: kaki menampilkan teks status
    localStorage.removeItem('fw.rail')
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    sessionStorage.removeItem('fw.rail.narrow')
    const btn = screen.getByRole('button', { name: /Status koneksi/ })
    expect(visibleText(btn)).toBe('Polines · memeriksa')
    expect(btn.getAttribute('aria-label')).toContain('Memeriksa')
    expect(btn.getAttribute('aria-label')).toContain(visibleText(btn)) // teks terlihat bagian dari nama aksesibel
  })
})

describe('P1 shell: header', () => {
  it('halaman utama tanpa breadcrumb (judul di kop halaman), judul tab memakai Campus NetMap', () => {
    render(<Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm' }]}>isi</Shell>)
    expect(screen.queryByRole('navigation', { name: 'Breadcrumb' })).toBeNull()
    expect(document.title).toBe('Alarm · Campus NetMap')
  })
  it('halaman detail: breadcrumb di topbar mulai dari halaman induk (tanpa nama produk)', () => {
    render(<Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm', href: '/alarm' }, { label: 'Alarm #12' }]}>isi</Shell>)
    const bc = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(bc.textContent).toBe('AlarmAlarm #12')
    expect(within(bc).getByRole('link', { name: 'Alarm' }).getAttribute('href')).toBe('/alarm')
    expect(document.title).toBe('Alarm #12 · Campus NetMap')
  })
  it('H26: avatar membuka menu dengan Profil saya, Tema, dan Keluar', async () => {
    const { useMe } = await import('../src/collab')
    useMe.setState({ name: 'Bahar', username: 'bahar', role: 'admin' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const trigger = screen.getByRole('button', { name: /Menu akun: Bahar/ })
    expect(trigger.getAttribute('aria-haspopup')).toBeTruthy()
    act(() => { fireEvent.click(trigger) })
    expect(await screen.findByText('Profil saya')).toBeTruthy()
    expect(screen.getAllByText('Akses')).toHaveLength(1) // hanya sidebar; menu avatar mengikuti mockup (tanpa Akses)
    expect(screen.getByText('Keluar')).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Gelap' })).toBeTruthy()
  })
})

describe('e3ad5b6 shell: isi halaman ada di <main> Shell di semua mode bleed', () => {
  it.each([[false], [true], ['split' as const]])('isi dirender di dalam main (bleed=%s)', (bleed) => {
    render(<Shell crumbs={[{ label: 'X' }]} bleed={bleed}>isi</Shell>)
    expect(screen.getByRole('main').textContent).toContain('isi')
  })
})

describe('M1 shell: rute aktif ditandai current dan badge alarm menampilkan hitungan', () => {
  it('item rute aktif memakai aria-current=page; item lain tidak', async () => {
    const { useRoute } = await import('../src/router')
    useRoute.setState({ path: '/alarm' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.getAllByRole('link', { name: /^Alarm/ })[0].getAttribute('aria-current')).toBe('page')
    expect(screen.getAllByRole('link', { name: /^Perangkat/ })[0].getAttribute('aria-current')).toBeNull()
    useRoute.setState({ path: '/' })
  })
  it('badge alarm menampilkan jumlah alarm terbuka', () => {
    useAlarms.setState({ active: [alarm({ id: 1 }), alarm({ id: 2 }), alarm({ id: 3, state: 'resolved' })] })
    // Jendela happy-dom selebar 1024: Shell otomatis jadi rail (D8). Badge hanya tampil di sidebar terbuka, jadi buka untuk sesi ini.
    sessionStorage.setItem('fw.rail.narrow', '0')
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.getAllByRole('link', { name: 'Alarm, 2 terbuka' })[0].textContent).toContain('2')
    sessionStorage.removeItem('fw.rail.narrow')
    useAlarms.setState({ active: [] })
  })
})

describe('D8 sidebar otomatis rail di 1024-1279', () => {
  it('jendela 1024: rail tertutup tanpa menulis fw.rail; fw.rail.narrow=0 membukanya untuk sesi saja', () => {
    localStorage.removeItem('fw.rail')
    sessionStorage.removeItem('fw.rail.narrow')
    expect(matchMedia('(min-width: 1024px) and (max-width: 1279.98px)').matches).toBe(true)
    useAlarms.setState({ active: [alarm({ id: 1 })] })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    // Rail 56px (opsi A); jumlah alarm tetap terlihat di atas ikon
    expect(document.querySelector('nav[style*="width: 56px"]')).not.toBeNull()
    expect(screen.getAllByRole('link', { name: 'Alarm, 1 terbuka' })[0].textContent).toContain('1')
    expect(localStorage.getItem('fw.rail')).toBeNull()
    cleanup()
    sessionStorage.setItem('fw.rail.narrow', '0')
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(document.querySelector('nav[style*="width: 240px"]')).not.toBeNull()
    expect(screen.getAllByRole('link', { name: 'Alarm, 1 terbuka' })[0].textContent).toContain('1')
    expect(localStorage.getItem('fw.rail')).toBeNull()
    sessionStorage.removeItem('fw.rail.narrow')
    useAlarms.setState({ active: [] })
  })
})

describe('06b097d editor: menu klik-kanan juga terbuka di atas pegangan objek terpilih', () => {
  const rightClick = (el: Element) => { fireEvent.mouseDown(el, { button: 2, clientX: 10, clientY: 10 }); fireEvent.contextMenu(el, { clientX: 10, clientY: 10 }) }
  const mount = () => { useEditor.setState({ editing: true }); render(<ContextMenu mapRef={{ current: null }} />) }
  const el = (tag: string, cls: string) => { const e = document.createElement(tag); e.className = cls; document.body.appendChild(e); return e }
  it('klik-kanan di marker DOM (pegangan editor) membuka menu', () => {
    mount()
    const marker = el('div', 'maplibregl-marker'), child = document.createElement('span'); marker.appendChild(child)
    act(() => rightClick(child))
    expect(screen.getByRole('menu', { name: 'Aksi editor' })).toBeTruthy()
  })
  it('klik-kanan di kanvas peta tetap membuka menu', () => {
    mount()
    act(() => rightClick(el('canvas', 'maplibregl-canvas')))
    expect(screen.getByRole('menu', { name: 'Aksi editor' })).toBeTruthy()
  })
  it('klik-kanan di elemen lain tidak membuka menu', () => {
    mount()
    act(() => rightClick(el('div', 'lain')))
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('12cdf63 ringkasan: peta kampus berputar 90° bila memanjang utara-selatan', () => {
  const box = (lng: number, lat: number, dLng: number, dLat: number) => [[lng, lat], [lng + dLng, lat + dLat]] as [[number, number], [number, number]]
  it('tanpa gedung: tidak diputar', () => expect(campusBearing(null)).toBe(0))
  it('properti: kotak jelas lebih tinggi dari lebar (setelah koreksi cos lintang) selalu 90°, selain itu 0°', () => {
    const lat = fc.double({ min: -60, max: 60, noNaN: true })
    const lng = fc.double({ min: -170, max: 170, noNaN: true })
    const span = fc.double({ min: 1e-4, max: 0.05, noNaN: true })
    fc.assert(fc.property(lng, lat, span, span, (x, y, w, h) => {
      const cos = Math.cos((y + h / 2) * Math.PI / 180), dx = w * cos
      const r = campusBearing(box(x, y, w, h))
      if (h > 1.5 * dx) expect(r).toBe(90)
      if (h < 1.3 * dx) expect(r).toBe(0)
    }), { numRuns: 300 })
  })
  it('lintang tinggi: lebar derajat sama jadi lebih sempit di bumi, jadi kotak persegi derajat sudah memanjang utara-selatan', () => {
    expect(campusBearing(box(100, 0, 0.01, 0.01))).toBe(0)
    expect(campusBearing(box(100, 60, 0.01, 0.01))).toBe(90) // cos 60° = 0,5 → lebar nyata 0,005 < 0,01 / 1,4
  })
})

describe('604181d label 3D: lapisan label punya stacking context sendiri', () => {
  it('onAdd memberi isolation: isolate pada elemen CSS2DRenderer', () => {
    const container = document.createElement('div'), canvasContainer = document.createElement('div')
    container.appendChild(canvasContainer)
    const map = { getContainer: () => container, getCanvasContainer: () => canvasContainer, getCanvas: () => ({ clientWidth: 100, clientHeight: 100 }), on: () => {}, off: () => {}, getZoom: () => 18 }
    const layer = createLabels3dLayer()
    layer.onAdd!(map as never, null as never)
    const el = container.children[1] as HTMLElement
    expect(el.getAttribute('aria-hidden')).toBe('true')
    expect(el.style.isolation).toBe('isolate')
  })
})

describe('6323f41 editor: urungkan saat offline tetap menahan penutupan tab', () => {
  const bm = maps.buildings as unknown as Map<string, unknown>
  const unload = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented }
  it('beforeunload dicegah setelah undo ketika sambungan putus (origin undoManager dihitung sebagai edit lokal)', () => {
    useDataStore.setState({ data: null }) // hook hanya perlu efeknya
    useSync.setState({ status: 'online', synced: true })
    renderHook(() => useEditorCtx())
    undoManager.clear()
    act(() => { ydoc.transact(() => bm.set('zz', { id: 'zz' }), LOCAL) }) // edit saat tersinkron: bersih
    expect(unload()).toBe(false)
    useSync.setState({ status: 'offline', synced: false })
    expect(unload()).toBe(false) // putus saja belum berarti ada yang belum tersinkron
    act(() => { undoManager.undo() }) // undo saat offline = origin undoManager
    expect(unload()).toBe(true)
    useSync.setState({ status: 'online', synced: true }) // tersinkron lagi: bersih
    expect(unload()).toBe(false)
  })
})
