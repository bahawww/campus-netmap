import { useState } from 'react'
import HistoryPanel from '../HistoryPanel'
import Leaderboard from '../Leaderboard'
import type { Data } from '../../dataStore'
import { cx, h2, tools } from '../../ui'
import { ArrowLeft } from '../../icons'
import { Button } from '@astryxdesign/core/Button'
import { ConfirmAction } from '../ConfirmAction'
import { toast } from '../../toast'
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
  const [pendingImport, setPendingImport] = useState<Data | null>(null)
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-(--color-border) pb-2">
        <Button label="Kembali" variant="ghost" size="sm" className="-ml-1.5" icon={<ArrowLeft aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setShowData(false)} />
        <span className="text-caption font-title text-(--color-fg)">Data &amp; riwayat</span>
      </div>
      <h2 className={cx(h2, 'mt-0')}>Ekspor &amp; impor</h2>
      <div className={tools}>
        <Button className="pointer-coarse:min-h-11" label="Ekspor JSON" variant="secondary" size="md" onClick={() => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
          a.download = 'netmap-export.json'
          a.click()
        }} />
        <Button className="pointer-coarse:min-h-11" label="Ekspor CSV" variant="secondary" size="md" onClick={() => {
          const bn = (id: string) => data.buildings.find((b) => b.id === id)
          const fl = (id: string, lv: number) => bn(id)?.floors.find((f) => f.level === lv)?.name ?? lv
          download('netmap-perangkat.csv', csv([['id', 'nama', 'jenis', 'model', 'ip', 'mac', 'port', 'status', 'gedung', 'lantai', 'ruang', 'catatan'],
            ...data.devices.features.map((f) => { const p = f.properties; return [p.id, p.name, p.type, p.model ?? '', p.ip, p.mac ?? '', p.ports ?? '', p.status, bn(p.building)?.name ?? '', fl(p.building, p.level), p.room, p.notes ?? ''] })]), 'text/csv')
          download('netmap-kabel.csv', csv([['id', 'dari', 'port_dari', 'ke', 'port_ke', 'jenis', 'label', 'panjang_m'],
            ...data.links.map((l) => [l.id, devName(l.a), l.portA ?? '', devName(l.b), l.portB ?? '', l.kind, l.label ?? '', lenOf(l).toFixed(1)])]), 'text/csv')
        }} />
        <label className="inline-flex h-8 flex-1 cursor-pointer pointer-coarse:h-11 items-center justify-center rounded-ctl border border-(--color-border-strong) bg-(--color-bg) px-3 text-body font-title whitespace-nowrap text-(--color-fg) hover:bg-(--color-surface)">Impor JSON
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
