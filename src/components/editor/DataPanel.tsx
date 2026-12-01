import { useState } from 'react'
import HistoryPanel from '../HistoryPanel'
import Leaderboard from '../Leaderboard'
import { useDataStore, type Data } from '../../dataStore'
import { cx, h2, hint, tools } from '../../ui'
import { ArrowLeft } from '../../icons'
import { Button } from '../ui/Button'
import { buttonCls } from '../ui/buttonStyles'
import { InlineConfirm } from '../ui/InlineConfirm'
import { toast } from '../ui/Toast'
import { csvCell } from '../../report'
import { MAX_GEOJSON_BYTES, parseRoomsGeoJSON } from '../../importRooms'
import { type EditorCtx } from './ctx'

const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n') // csvCell: netralkan = + - @ (rumus Excel)
const download = (name: string, text: string, type: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
}
export default function DataPanel({ ctx }: { ctx: EditorCtx }) {
  const { setBuilding, data, importAll, setShowData, lenOf, devName, building, level } = ctx
  const addRooms = useDataStore((s) => s.addRooms)
  const [pendingImport, setPendingImport] = useState<Data | null>(null)
  const [importMsg, setImportMsg] = useState<string | null>(null)
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-(--color-border) pb-2">
        <Button variant="ghost" size="sm" className="-ml-1.5" icon={<ArrowLeft aria-hidden="true" className="size-3.5" />} onClick={() => setShowData(false)}>
          Kembali
        </Button>
        <span className="text-caption font-title text-(--color-fg)">Data &amp; riwayat</span>
      </div>
      <h2 className={cx(h2, 'mt-0')}>Ekspor &amp; impor</h2>
      <div className={tools}>
        <Button variant="secondary" size="md" onClick={() => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
          a.download = 'netmap-export.json'
          a.click()
        }}>Ekspor JSON</Button>
        <Button variant="secondary" size="md" onClick={() => {
          const bn = (id: string) => data.buildings.find((b) => b.id === id)
          const fl = (id: string, lv: number) => bn(id)?.floors.find((f) => f.level === lv)?.name ?? lv
          download('netmap-perangkat.csv', csv([['id', 'nama', 'jenis', 'model', 'ip', 'mac', 'port', 'status', 'gedung', 'lantai', 'ruang', 'catatan'],
            ...data.devices.features.map((f) => { const p = f.properties; return [p.id, p.name, p.type, p.model ?? '', p.ip, p.mac ?? '', p.ports ?? '', p.status, bn(p.building)?.name ?? '', fl(p.building, p.level), p.room, p.notes ?? ''] })]), 'text/csv')
          download('netmap-kabel.csv', csv([['id', 'dari', 'port_dari', 'ke', 'port_ke', 'jenis', 'label', 'panjang_m'],
            ...data.links.map((l) => [l.id, devName(l.a), l.portA ?? '', devName(l.b), l.portB ?? '', l.kind, l.label ?? '', lenOf(l).toFixed(1)])]), 'text/csv')
        }}>Ekspor CSV</Button>
        <label className={cx(buttonCls({ variant: 'secondary', size: 'md' }), 'flex-1')}>Impor JSON
          <input type="file" accept="application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              const d = JSON.parse(await f.text())
              if (!Array.isArray(d.buildings) || !d.buildings.length || !d.rooms?.features || !d.devices?.features) throw new Error('format salah')
              setPendingImport(d)
            } catch (err) { toast.error(`Impor gagal: ${err instanceof Error ? err.message : err}`) }
          }} />
        </label>
        <label className={cx(buttonCls({ variant: 'secondary', size: 'md' }), 'w-full')}>Impor ruangan (GeoJSON)
          <input type="file" accept=".geojson,.json,application/geo+json,application/json" hidden onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              if (f.size > MAX_GEOJSON_BYTES) throw new Error('File terlalu besar (maks. 2 MB)')
              const parsed = parseRoomsGeoJSON(await f.text())
              const added = addRooms(building.id, level, parsed.rooms)
              const skipped = parsed.skipped + (parsed.rooms.length - added.length)
              setImportMsg(`${added.length} ruangan ditambah, ${skipped} dilewati`)
            } catch (err) {
              setImportMsg(null)
              toast.error(`Impor ruangan gagal: ${err instanceof Error ? err.message : err}`)
            }
          }} />
        </label>
      </div>
      {importMsg && <p className={cx(hint, 'my-1.5')} role="status">{importMsg}</p>}
      <InlineConfirm
        open={pendingImport !== null}
        onOpenChange={(o) => { if (!o) setPendingImport(null) }}
        question="Ganti semua data peta?"
        body="Seluruh data peta diganti dengan isi file. Bisa di-undo."
        confirmText="Ganti"
        danger
        className="my-2"
        onConfirm={() => {
          if (!pendingImport) return
          importAll(pendingImport)
          setBuilding(pendingImport.buildings[0].id)
          setPendingImport(null)
        }}
      />
      <HistoryPanel />
      <Leaderboard />
    </div>
  )
}
