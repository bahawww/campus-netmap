import HistoryPanel from '../HistoryPanel'
import Leaderboard from '../Leaderboard'
import { btn, cx, h2, tools } from '../../ui'
import { ArrowLeft } from 'lucide-react'
import { toast } from '../ui/Toast'
import { confirmDialog } from '../ui/ConfirmDialog'
import { csvCell } from '../../report'
import { type EditorCtx } from './ctx'

const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n') // csvCell: netralkan = + - @ (rumus Excel)
const download = (name: string, text: string, type: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
}
export default function DataPanel({ ctx }: { ctx: EditorCtx }) {
  const { setBuilding, data, importAll, setShowData, lenOf, devName } = ctx
  return (
    <>
        <div>
          <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <button type="button" className={cx(btn('ghost', 'sm'), '-ml-1.5 px-2 text-slate-700')} onClick={() => setShowData(false)}>
              <ArrowLeft className="size-3.5" /> Kembali
            </button>
            <span className="text-xs font-semibold text-slate-700">Data &amp; riwayat</span>
          </div>
          <h2 className={cx(h2, 'mt-0')}>Ekspor &amp; impor</h2>
          <div className={tools}>
            <button type="button" className={btn()} onClick={() => {
              const a = document.createElement('a')
              a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
              a.download = 'netmap-export.json'
              a.click()
            }}>Ekspor JSON</button>
            <button type="button" className={btn()} onClick={() => {
              const bn = (id: string) => data.buildings.find((b) => b.id === id)
              const fl = (id: string, lv: number) => bn(id)?.floors.find((f) => f.level === lv)?.name ?? lv
              download('netmap-perangkat.csv', csv([['id', 'nama', 'jenis', 'model', 'ip', 'mac', 'port', 'status', 'gedung', 'lantai', 'ruang', 'catatan'],
                ...data.devices.features.map((f) => { const p = f.properties; return [p.id, p.name, p.type, p.model ?? '', p.ip, p.mac ?? '', p.ports ?? '', p.status, bn(p.building)?.name ?? '', fl(p.building, p.level), p.room, p.notes ?? ''] })]), 'text/csv')
              download('netmap-kabel.csv', csv([['id', 'dari', 'port_dari', 'ke', 'port_ke', 'jenis', 'label', 'panjang_m'],
                ...data.links.map((l) => [l.id, devName(l.a), l.portA ?? '', devName(l.b), l.portB ?? '', l.kind, l.label ?? '', lenOf(l).toFixed(1)])]), 'text/csv')
            }}>Ekspor CSV</button>
            <label className={cx(btn(), 'flex-1')}>Impor JSON
              <input type="file" accept="application/json" hidden onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                try {
                  const d = JSON.parse(await f.text())
                  if (!Array.isArray(d.buildings) || !d.buildings.length || !d.rooms?.features || !d.devices?.features) throw new Error('format salah')
                  if (await confirmDialog({ title: 'Ganti semua data peta?', body: 'Seluruh data peta diganti dengan isi file. Bisa di-undo.', danger: true, confirmText: 'Ganti' })) { importAll(d); setBuilding(d.buildings[0].id) }
                } catch (err) { toast.error(`Impor gagal: ${err instanceof Error ? err.message : err}`) }
              }} />
            </label>
          </div>
          <HistoryPanel />
          <Leaderboard />
        </div>
    </>
  )
}
