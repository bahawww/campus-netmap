import { useState } from 'react'
import HistoryPanel from '../HistoryPanel'
import Leaderboard from '../Leaderboard'
import type { Data } from '../../dataStore'
import { ArrowLeft, PanelRightClose } from '../../icons'
import { Button, IconButton } from '../../ui'
import { ConfirmAction } from '../ConfirmAction'
import { toast } from '../../toast'
import { csvCell } from '../../report'
import { type EditorCtx } from './ctx'

const csv = (rows: (string | number)[][]) => rows.map((r) => r.map(csvCell).join(',')).join('\n') // csvCell: netralkan = + - @ (rumus Excel)
const download = (name: string, text: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
export default function DataPanel({ ctx, onMinimize }: { ctx: EditorCtx; onMinimize?: () => void }) {
  const { setBuilding, data, importAll, setShowData, lenOf, devName } = ctx
  const [pendingImport, setPendingImport] = useState<Data | null>(null)
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-line pb-2">
        <Button label="Kembali" variant="ghost" size="sm" className="-ml-2" icon={<ArrowLeft aria-hidden="true" className="w-4 h-4 shrink-0" />} onClick={() => setShowData(false)} />
        <span className="min-w-0 flex-1 truncate text-right text-caption font-emphasis text-fg">Data &amp; riwayat</span>
        {onMinimize && (
          <span data-editor-props-close className="-mr-2 inline-flex shrink-0">
            <IconButton
              label="Sembunyikan Data & riwayat"
              tooltip="Sembunyikan Data & riwayat (])"
              variant="ghost"
              size="sm"
              icon={<PanelRightClose aria-hidden="true" size={16} className="shrink-0" />}
              onClick={onMinimize}
            />
          </span>
        )}
      </div>
      <h2 className="text-caption mt-5 mb-2 font-emphasis text-fg">Ekspor &amp; impor</h2>
      <div className="my-2 flex flex-wrap gap-2">
        <Button className="min-w-0 flex-1 coarse:min-h-11" label="Ekspor JSON" variant="secondary" size="sm" onClick={() => {
          download('netmap-export.json', JSON.stringify(data, null, 1), 'application/json')
        }} />
        <Button className="min-w-0 flex-1 coarse:min-h-11" label="Ekspor CSV" variant="secondary" size="sm" onClick={() => {
          const bn = (id: string) => data.buildings.find((b) => b.id === id)
          const fl = (id: string, lv: number) => bn(id)?.floors.find((f) => f.level === lv)?.name ?? lv
          download('netmap-perangkat.csv', csv([['id', 'nama', 'jenis', 'model', 'ip', 'mac', 'port', 'status', 'gedung', 'lantai', 'ruang', 'catatan'],
            ...data.devices.features.map((f) => { const p = f.properties; return [p.id, p.name, p.type, p.model ?? '', p.ip, p.mac ?? '', p.ports ?? '', p.status, bn(p.building)?.name ?? '', fl(p.building, p.level), p.room, p.notes ?? ''] })]), 'text/csv')
          download('netmap-kabel.csv', csv([['id', 'dari', 'port_dari', 'ke', 'port_ke', 'jenis', 'label', 'panjang_m'],
            ...data.links.map((l) => [l.id, devName(l.a), l.portA ?? '', devName(l.b), l.portB ?? '', l.kind, l.label ?? '', lenOf(l).toFixed(1)])]), 'text/csv')
        }} />
        <label className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center rounded-pill border border-line-strong bg-surface px-3 whitespace-nowrap text-fg coarse:h-11 hover:bg-surface-subtle text-body font-emphasis">Impor JSON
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
      </div>
      <ConfirmAction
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
