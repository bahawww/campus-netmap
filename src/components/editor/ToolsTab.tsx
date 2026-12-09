import { useDataStore } from '../../dataStore'
import { useEditor, type Tool } from '../../editorStore'
import { type DeviceType, type LinkKind } from '../../types'
import { useState } from 'react'
import { Plus } from '../../icons'
import { center, distM, floorShape, insideNear, open, pointInBuilding, pointInRing, type Pt } from '../../geo'
import { cx, grid2, h2, hint, input, label as labelCls, row, section, select as selectCls, summary, tools } from '../../ui'
import { Button } from './controls'
import { NumField } from '../inspectors'
import { LINKS } from '../editorConsts'
import { webmcpFormProps, webmcpParamProps } from '../../webmcp'
import { toast } from '../../toast'
import { type EditorCtx } from './ctx'
import LayersPanel from './LayersPanel'
import { num } from '../../format'
import { runAutoRouteFloor } from '../../cableRouteActions'
import ApPlannerSection from './ApPlannerSection'
import StampsSection from './StampsSection'
import { useOnion } from '../../floorOps'

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'select', label: 'Pilih', hint: 'Klik ruangan (Shift = tambah pilihan, Ctrl+A = semua). Shift+seret = kotak pilih. Seret titik bulat = bentuk, kotak = ukuran, lingkaran tengah = geser. Klik titik kecil di sisi = tambah titik; klik dua kali titik = hapus. Panah = geser 0,5 m (Shift 5 m).' },
  { id: 'rect', label: 'Kotak', hint: 'Klik dua sudut berseberangan. Garis bantu muncul saat sejajar dengan ruangan lain.' },
  { id: 'poly', label: 'Poligon', hint: 'Klik tiap sudut. Enter atau klik dua kali = selesai. Backspace = undo titik. Esc = batal.' },
]

// Jarak penggaris saat ini: komponen kecil sendiri karena ikut berubah di setiap gerakan kursor
function RulerM() {
  const m = useEditor((s) => (s.draft.length >= 2 ? distM(s.draft[0], s.draft[1]) : s.draft.length && s.cursor ? distM(s.draft[0], s.cursor) : 0))
  return <>{num(m, 2)}</>
}
export default function ToolsTab({ ctx }: { ctx: EditorCtx }) {
  const { level, ed, tool, draft, clip, building, sel, devName, dev, data, goTo, floorLinks, floors, bmode } = ctx
  const onion = useOnion((s) => s.on)
  // Tujuan tambah perangkat: gedung + ruangan dipilih dari daftar (tanpa seret di peta). '' = gedung aktif / titik bebas di lantai aktif.
  const [addBid, setAddBid] = useState('')
  const [addRoom, setAddRoom] = useState('')
  const tb = data.buildings.find((b) => b.id === addBid) ?? building
  const tRooms = data.rooms.features
    .filter((f) => f.properties.building === tb.id && (f.properties.kind === 'room' || f.properties.kind === 'corridor'))
    .sort((a, b) => a.properties.level - b.properties.level || (a.properties.name ?? '').localeCompare(b.properties.name ?? '', 'id', { numeric: true }))
  return (
    <>
      <details className={section} open>
        <summary className={summary}>Tambah perangkat cepat</summary>
        <form
          className="mt-2 space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            const fd = new FormData(e.currentTarget)
            const devType = (String(fd.get('type') ?? 'switch') as DeviceType)
            const devName = String(fd.get('name') ?? '').trim() || `${devType.toUpperCase()}-Baru`
            const devIp = String(fd.get('ip') ?? '').trim()
            const devMac = String(fd.get('mac') ?? '').trim()
            const r = tRooms.find((f) => f.properties.id === addRoom)
            const lv = r ? r.properties.level : tb.id === building.id ? level : tb.floors[0]?.level ?? 0
            let pt: Pt | null
            if (r) {
              const ring = open(r.geometry.coordinates[0])
              const n = data.devices.features.filter((f) => f.properties.building === tb.id && f.properties.level === lv && pointInRing(f.geometry.coordinates as Pt, ring)).length
              pt = insideNear(ring, center(ring), n)
            } else pt = pointInBuilding(floorShape(tb, lv))
            if (!pt) return toast.error('Tidak ada titik kosong di dalam denah gedung. Pilih ruangan.')
            const [id] = useDataStore.getState().addDevices(tb.id, lv, [{
              pt,
              type: devType,
              name: devName,
              ...(devIp ? { ip: devIp } : {}),
              ...(r ? { room: r.properties.name } : {}),
            }])
            if (!id) return toast.error('Perangkat tidak ditambahkan: titik di luar denah gedung.')
            if (devMac) useDataStore.getState().updateDevice(id, { mac: devMac })
            goTo(tb.id, lv, [id]) // pindah ke gedung + lantai tujuan supaya perangkat baru langsung terlihat & terpilih
            e.currentTarget.reset()
            toast.success(`Perangkat "${devName}" ditambahkan di ${tb.name}${r ? ` · ${r.properties.name}` : ''}.`)
          }}
          {...webmcpFormProps({
            name: 'add_device',
            description: 'Add a new network device (router, switch, ap, or server) to a chosen building and room (default: active building and floor).',
            autoSubmit: false,
          })}
        >
          <div className={grid2}>
            <label className={labelCls}>Gedung
              <select className={selectCls} value={tb.id} onChange={(e) => { setAddBid(e.target.value); setAddRoom('') }}>
                {data.buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </label>
            <label className={labelCls}>Ruangan
              <select className={selectCls} value={addRoom} onChange={(e) => setAddRoom(e.target.value)}>
                <option value="">— Titik bebas —</option>
                {tb.floors.map((fl) => {
                  const rs = tRooms.filter((f) => f.properties.level === fl.level)
                  return rs.length ? <optgroup key={fl.level} label={fl.name.trim()}>{rs.map((f) => <option key={f.properties.id} value={f.properties.id}>{f.properties.name || (f.properties.kind === 'corridor' ? 'Koridor' : 'Tanpa nama')}</option>)}</optgroup> : null
                })}
              </select>
            </label>
          </div>
          <label className={labelCls}>Nama perangkat <input name="name" required placeholder="SW-L1-01" className={input} {...webmcpParamProps('Device hostname or label.')} /></label>
          <div className={grid2}>
            <label className={labelCls}>Jenis
              <select name="type" defaultValue="switch" className={selectCls} {...webmcpParamProps('Device type: router, switch, ap, or server.')}>
                <option value="router">Router</option>
                <option value="switch">Switch</option>
                <option value="ap">Access point</option>
                <option value="server">Server</option>
              </select>
            </label>
            <label className={labelCls}>IP <input name="ip" placeholder="192.168.1.10" className={input} {...webmcpParamProps('Optional IPv4 address.')} /></label>
          </div>
          <label className={labelCls}>MAC <input name="mac" placeholder="AA:BB:CC:DD:EE:FF" className={input} {...webmcpParamProps('Optional MAC address.')} /></label>
          <Button type="submit" variant="secondary" size="sm" className="w-full" icon={<Plus aria-hidden="true" className="size-4 shrink-0" />}>Tambah perangkat</Button>
        </form>
      </details>
      <ApPlannerSection ctx={ctx} />
      <StampsSection ctx={ctx} />
      <div className="mt-4 rounded-ctl bg-(--color-surface) p-3">
        <div className="text-caption font-title text-(--color-muted)">Alat aktif</div>
        <div className="text-body font-title text-(--color-fg)">{TOOLS.find((t) => t.id === tool)?.label ?? tool}</div>
        <p className={cx(hint, 'mt-1.5')}>{TOOLS.find((t) => t.id === tool)?.hint}</p>
      </div>
      {tool === 'poly' && (
        <div className={row}>
          <Button variant="secondary" size="md" disabled={draft.length < 3} onClick={ed.finishPoly}>Selesai ({draft.length} titik)</Button>
          <Button variant="secondary" size="md" onClick={ed.cancelDraft}>Batal</Button>
        </div>
      )}
      {tool === 'ruler' && <p className={hint}>Klik dua titik untuk mengukur (snap ke dinding/ruangan). Jarak: <b><RulerM /> m</b></p>}
      {tool === 'link' && <p className={hint}>{ed.linkFrom ? `Dari ${devName(ed.linkFrom)}: klik perangkat tujuan (klik lagi perangkat yang sama = batal).` : 'Klik perangkat asal, lalu perangkat tujuan. Klik kabel di alat Pilih untuk mengubah atau menghapus.'}</p>}
      {tool === 'device' && <p className={hint}>Klik peta untuk menaruh {ed.deviceType}. Esc = selesai. Seret perangkat terpilih untuk memindah.</p>}
      <p className={cx(hint, 'mt-3')}>Alat gambar, perangkat, snap, grid, dan mode fokus ada di toolbar di atas peta. Tekan ? untuk daftar pintasan.</p>
      <h2 className={h2}>Opsi alat</h2>
      <div className={grid2}>
        <NumField label="Lebar pintu baru (m)" value={ed.doorWidth} step="0.1" min="0.4" onCommit={(v) => { if (v >= 0.4) ed.setDoorWidth(v) }} />
        <label className={labelCls}>Jenis kabel baru
          <select className={selectCls} value={ed.linkKind} onChange={(e) => ed.setLinkKind(e.target.value as LinkKind)}>
            {LINKS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </select>
        </label>
      </div>
      <LayersPanel ctx={ctx} />
      {!bmode && floors.some((f) => f.level < level) && (
        <div className={tools}>
          <Button variant="secondary" size="md" pressed={onion} title="Ruangan lantai bawah tampil putus-putus sebagai patokan menjiplak (2D)" onClick={() => useOnion.getState().toggle()} className="pointer-coarse:min-h-11">Bayangan lantai bawah</Button>
        </div>
      )}
      <h2 className={h2}>Jaringan &amp; kabel</h2>
      <div className={tools}>
        <Button variant="secondary" size="md" disabled={!floorLinks.length} title="Rutekan semua kabel di lantai aktif melewati koridor" onClick={runAutoRouteFloor}>
          Rutekan semua kabel di lantai ini
        </Button>
      </div>
      <h2 className={h2}>Salin &amp; tempel</h2>
      <div className={tools}>
        <Button variant="secondary" size="md" disabled={!sel.length && !dev} title="Ctrl+C" onClick={ed.copy}>Salin</Button>
        <Button variant="secondary" size="md" disabled={!clip} title="Ctrl+V: tempel di gedung + lantai aktif" onClick={ed.paste}>Tempel{clip ? ` (${clip})` : ''}</Button>
        <Button variant="secondary" size="md" disabled={!sel.length} title="Ctrl+D" onClick={ed.duplicate}>Duplikat</Button>
      </div>
    </>
  )
}
