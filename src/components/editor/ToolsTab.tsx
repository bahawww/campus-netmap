import { useDataStore } from '../../dataStore'
import { useEditor, type Tool } from '../../editorStore'
import { type DeviceType, type LinkKind } from '../../types'
import { distM, pointInBuilding, type Pt } from '../../geo'
import { btn, check, chk, cx, grid2, h2, hint, input, label as labelCls, row, section, select as selectCls, summary, tools } from '../../ui'
import { NumField } from '../inspectors'
import { LINKS } from '../editorConsts'
import { webmcpFormProps, webmcpParamProps } from '../../webmcp'
import { toast } from '../ui/Toast'
import { type EditorCtx } from './ctx'

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'select', label: 'Pilih', hint: 'Klik ruangan (Shift = tambah pilihan, Ctrl+A = semua). Shift+seret = kotak pilih. Seret titik bulat = bentuk, kotak biru = ukuran, lingkaran tengah = geser. Klik titik kecil di sisi = tambah titik; klik dua kali titik = hapus. Panah = geser 0,5 m (Shift 5 m).' },
  { id: 'rect', label: 'Kotak', hint: 'Klik dua sudut berseberangan. Garis bantu muncul saat sejajar dengan ruangan lain.' },
  { id: 'poly', label: 'Poligon', hint: 'Klik tiap sudut. Enter atau klik dua kali = selesai. Backspace = undo titik. Esc = batal.' },
]

// Jarak penggaris saat ini: komponen kecil sendiri karena ikut berubah di setiap gerakan kursor
function RulerM() {
  const m = useEditor((s) => (s.draft.length >= 2 ? distM(s.draft[0], s.draft[1]) : s.draft.length && s.cursor ? distM(s.draft[0], s.cursor) : 0))
  return <>{m.toFixed(2)}</>
}
export default function ToolsTab({ ctx }: { ctx: EditorCtx }) {
  const { level, ed, tool, select, draft, clip, showLinks, showLabels, toggleView, building, sel, devName, dev } = ctx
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
            const pt = pointInBuilding(building as { outline: Pt[]; holes?: Pt[][] })
            if (!pt) return toast.error('Tidak ada titik kosong di dalam denah gedung. Tambah perangkat lewat toolbar di peta.')
            const [id] = useDataStore.getState().addDevices(building.id, level, [{
              pt,
              type: devType,
              name: devName,
              ...(devIp ? { ip: devIp } : {}),
            }])
            if (!id) return toast.error('Perangkat tidak ditambahkan: titik di luar denah gedung.')
            if (devMac) useDataStore.getState().updateDevice(id, { mac: devMac })
            select([id])
            e.currentTarget.reset()
            toast.success(`Perangkat "${devName}" ditambahkan.`)
          }}
          {...webmcpFormProps({
            name: 'add_device',
            description: 'Add a new network device (router, switch, ap, or server) to the active building and floor.',
            autoSubmit: false,
          })}
        >
          <label className={labelCls}>Nama perangkat <input name="name" required placeholder="SW-L1-01" className={input} {...webmcpParamProps('Device hostname or label.')} /></label>
          <div className={grid2}>
            <label className={labelCls}>Jenis
              <select name="type" defaultValue="switch" className={selectCls} {...webmcpParamProps('Device type: router, switch, ap, or server.')}>
                <option value="router">Router</option>
                <option value="switch">Switch</option>
                <option value="ap">Access Point</option>
                <option value="server">Server</option>
              </select>
            </label>
            <label className={labelCls}>IP <input name="ip" placeholder="192.168.1.10" className={input} {...webmcpParamProps('Optional IPv4 address.')} /></label>
          </div>
          <label className={labelCls}>MAC <input name="mac" placeholder="AA:BB:CC:DD:EE:FF" className={input} {...webmcpParamProps('Optional MAC address.')} /></label>
          <button type="submit" className={cx(btn('primary', 'sm'), 'w-full')}>+ Tambah perangkat</button>
        </form>
      </details>
      <div className="mt-4 rounded-lg bg-slate-50 p-3 ring-1 ring-slate-200">
        <div className="text-xs font-medium text-slate-500">Alat aktif</div>
        <div className="text-sm font-semibold text-slate-900">{TOOLS.find((t) => t.id === tool)?.label ?? tool}</div>
        <p className={cx(hint, 'mt-1.5')}>{TOOLS.find((t) => t.id === tool)?.hint}</p>
      </div>
      {tool === 'poly' && <div className={row}><button className={btn()} disabled={draft.length < 3} onClick={ed.finishPoly}>Selesai ({draft.length} titik)</button><button className={btn()} onClick={ed.cancelDraft}>Batal</button></div>}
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
      <h2 className={h2}>Tampilan</h2>
      <div className={tools}>
        <label className={chk}><input type="checkbox" className={check} checked={showLinks} onChange={() => toggleView('showLinks')} /> Kabel</label>
        <label className={chk}><input type="checkbox" className={check} checked={showLabels} onChange={() => toggleView('showLabels')} /> Label</label>
        <label className={chk} title="Ukuran & luas di bawah nama ruangan saat zoom dekat"><input type="checkbox" className={check} checked={ed.showDims} onChange={ed.toggleDims} /> Ukuran ruangan</label>
      </div>
      <h2 className={h2}>Salin & tempel</h2>
      <div className={tools}>
        <button className={btn()} disabled={!sel.length && !dev} title="Ctrl+C" onClick={ed.copy}>Salin</button>
        <button className={btn()} disabled={!clip} title="Ctrl+V: tempel di gedung + lantai aktif" onClick={ed.paste}>Tempel{clip ? ` (${clip})` : ''}</button>
        <button className={btn()} disabled={!sel.length} title="Ctrl+D" onClick={ed.duplicate}>Duplikat</button>
      </div>
    </>
  )
}
