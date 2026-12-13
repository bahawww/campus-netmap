import { useState } from 'react'
import HistoryPanel from '../HistoryPanel'
import Leaderboard from '../Leaderboard'
import type { Data } from '../../dataStore'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../styles/app.stylex'
import { fw, t } from '../../styles/ui'
import { kit } from '../../styles/kit'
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
      <div {...stylex.props(s.head)}>
        <Button label="Kembali" variant="ghost" size="sm" xstyle={s.back} icon={<ArrowLeft aria-hidden="true" {...stylex.props(s.arrow)} />} onClick={() => setShowData(false)} />
        <span {...stylex.props(t.caption, fw.title, s.fg)}>Data &amp; riwayat</span>
      </div>
      <h2 {...stylex.props(kit.h2, s.h2)}>Ekspor &amp; impor</h2>
      <div {...stylex.props(kit.tools)}>
        <Button xstyle={s.tool} label="Ekspor JSON" variant="secondary" size="md" onClick={() => {
          const a = document.createElement('a')
          a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }))
          a.download = 'netmap-export.json'
          a.click()
        }} />
        <Button xstyle={s.tool} label="Ekspor CSV" variant="secondary" size="md" onClick={() => {
          const bn = (id: string) => data.buildings.find((b) => b.id === id)
          const fl = (id: string, lv: number) => bn(id)?.floors.find((f) => f.level === lv)?.name ?? lv
          download('netmap-perangkat.csv', csv([['id', 'nama', 'jenis', 'model', 'ip', 'mac', 'port', 'status', 'gedung', 'lantai', 'ruang', 'catatan'],
            ...data.devices.features.map((f) => { const p = f.properties; return [p.id, p.name, p.type, p.model ?? '', p.ip, p.mac ?? '', p.ports ?? '', p.status, bn(p.building)?.name ?? '', fl(p.building, p.level), p.room, p.notes ?? ''] })]), 'text/csv')
          download('netmap-kabel.csv', csv([['id', 'dari', 'port_dari', 'ke', 'port_ke', 'jenis', 'label', 'panjang_m'],
            ...data.links.map((l) => [l.id, devName(l.a), l.portA ?? '', devName(l.b), l.portB ?? '', l.kind, l.label ?? '', lenOf(l).toFixed(1)])]), 'text/csv')
        }} />
        <label {...stylex.props(s.file, t.body, fw.title)}>Impor JSON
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
        xstyle={s.confirm}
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

const s = stylex.create({
  head: { marginBottom: '0.75rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: c.border, paddingBottom: '0.5rem' },
  back: { marginLeft: '-0.375rem' },
  arrow: { width: '1rem', height: '1rem', flexShrink: 0 },
  fg: { color: c.fg },
  h2: { marginTop: 0 },
  tool: { flex: 1, minHeight: { default: null, [bp.coarse]: '2.75rem' } },
  file: {
    display: 'inline-flex', height: { default: '2rem', [bp.coarse]: '2.75rem' }, flex: 1, cursor: 'pointer', alignItems: 'center', justifyContent: 'center',
    borderRadius: r.ctl, borderWidth: 1, borderStyle: 'solid', borderColor: c.borderStrong,
    backgroundColor: { default: c.bg, ':hover': { default: null, [bp.hover]: c.surface } },
    paddingInline: '0.75rem', whiteSpace: 'nowrap', color: c.fg,
  },
  confirm: { marginBlock: '0.5rem' },
})
