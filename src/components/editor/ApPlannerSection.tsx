import { useEffect, useRef, useState } from 'react'
import { applyPlannedAps, buildApPlanPreview, DEFAULT_MAX_NEW, DEFAULT_TARGET_DEAD_PCT, useApPlanner } from '../../apPlanner'
import { useApPlannerOpen } from '../../apPlannerActions'
import { DEFAULT_TX } from '../../coverage'
import { useMapStore } from '../../store'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../styles/app.stylex'
import { fw, t } from '../../styles/ui'
import { kit } from '../../styles/kit'
import { Button } from '@astryxdesign/core/Button'
import { toast } from '../../toast'
import type { EditorCtx } from './ctx'
import { NumScrub, PropRow } from './kit'

const clamp = (v: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback

// Isi bagian "Rencana AP otomatis"; lipatan + lazy-load di Properti lantai (FloorProps)
export default function ApPlannerSection({ ctx }: { ctx: EditorCtx }) {
  const { building, level, data, ed } = ctx
  const wallDb = useMapStore((s) => s.wallDb)
  const preview = useApPlanner((s) => s.preview)
  const setPreview = useApPlanner((s) => s.setPreview)
  const clear = () => setPreview(null)
  const want = useApPlannerOpen((s) => s.want)

  const [maxNew, setMaxNew] = useState(DEFAULT_MAX_NEW)
  const [targetDeadPct, setTargetDeadPct] = useState(DEFAULT_TARGET_DEAD_PCT)
  const [txPower, setTxPower] = useState(DEFAULT_TX)

  const ref = useRef<HTMLDivElement>(null)

  // Dibuka dari palette: bawa ke layar, fokus isian pertama, kosongkan permintaan
  useEffect(() => {
    if (!want) return
    ref.current?.scrollIntoView({ block: 'nearest' })
    ref.current?.querySelector('input')?.focus()
    useApPlannerOpen.getState().clear()
  }, [want])

  const activePreview = preview && preview.buildingId === building.id && preview.level === level ? preview : null

  const runPlan = () => {
    const nextMax = Math.round(clamp(maxNew, 1, 20, DEFAULT_MAX_NEW))
    const nextTarget = clamp(targetDeadPct, 0, 100, DEFAULT_TARGET_DEAD_PCT)
    const nextTx = clamp(txPower, 0, 30, DEFAULT_TX)
    setMaxNew(nextMax)
    setTargetDeadPct(nextTarget)
    setTxPower(nextTx)
    const next = buildApPlanPreview({
      building,
      level,
      rooms: data.rooms,
      devices: data.devices,
      maxNew: nextMax,
      targetDeadPct: nextTarget,
      txPower: nextTx,
      wallDb,
    })
    setPreview(next)
  }

  const applyPlan = () => {
    if (!activePreview || !activePreview.items.length) return
    const ids = applyPlannedAps(activePreview)
    clear()
    if (!ids.length) return toast.error('AP tidak ditambahkan: titik di luar denah gedung.')
    ed.select(ids)
    toast.success(`${ids.length} AP ditambahkan di ${building.name}.`)
  }

  return (
    <div ref={ref} {...stylex.props(s.root)}>
        <PropRow label="Maks AP baru"><NumScrub label="" ariaLabel="Maks AP baru" value={maxNew} min={1} max={20} onCommit={setMaxNew} /></PropRow>
        <PropRow label="Area mati ≤"><NumScrub label="" ariaLabel="Target area tanpa sinyal (%)" value={targetDeadPct} min={0} max={100} unit="%" onCommit={setTargetDeadPct} /></PropRow>
        <PropRow label="Daya pancar"><NumScrub label="" ariaLabel="Daya pancar (dBm)" value={txPower} min={0} max={30} unit="dBm" onCommit={setTxPower} /></PropRow>
        <Button xstyle={s.touch} label="Hitung" variant="secondary" size="sm" width="100%" onClick={runPlan} />

        {activePreview && (
          <div {...stylex.props(s.preview)}>
            <p {...stylex.props(t.caption, fw.title, s.fg, s.tabular, s.gap2)}>
              Area tanpa sinyal {Math.round(activePreview.result.deadBefore)}% → {Math.round(activePreview.result.deadAfter)}%
            </p>
            {activePreview.result.timedOut && (
              <p {...stylex.props(kit.hint, s.gap2)}>Batas waktu hitung tercapai; hasil terbaik sementara ditampilkan.</p>
            )}
            {activePreview.items.length > 0 ? (
              <>
                <ol {...stylex.props(s.list, t.caption)}>
                  {activePreview.items.map((it, idx) => (
                    <li key={it.name} {...stylex.props(s.item, s.gap1)}>
                      <span {...stylex.props(s.itemText, s.fg)}>
                        <span {...stylex.props(s.idx, s.tabular)}>{idx + 1}.</span>
                        <span {...stylex.props(fw.title)}>{it.name}</span>
                        {it.room && <span {...stylex.props(s.muted)}> · {it.room}</span>}
                      </span>
                      <span {...stylex.props(s.pct, t.micro)}>
                        {Math.round(it.deadPct)}%
                      </span>
                    </li>
                  ))}
                </ol>
                <div {...stylex.props(s.row)}>
                  <Button label={`Terapkan ${activePreview.items.length} AP`} variant="primary" size="sm" xstyle={s.grow} onClick={applyPlan} />
                  <Button xstyle={s.touch} label="Batal" variant="secondary" size="sm" onClick={clear} />
                </div>
              </>
            ) : (
              <>
                <p {...stylex.props(kit.hint, s.gap2)}>
                  {activePreview.result.deadBefore <= targetDeadPct
                    ? 'Target sinyal sudah tercapai tanpa AP baru.'
                    : 'Tidak ada titik kandidat AP di ruangan atau koridor lantai ini.'}
                </p>
                <Button xstyle={s.touch} label="Batal" variant="secondary" size="sm" width="100%" onClick={clear} />
              </>
            )}
          </div>
        )}
    </div>
  )
}

const s = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: '0.375rem' },
  touch: { minHeight: { default: null, [bp.coarse]: '2.75rem' } },
  // dulu space-y-2 / space-y-1: jarak bawah pada anak yang bukan terakhir
  preview: { borderRadius: r.ctl, backgroundColor: c.surface, padding: '0.625rem' },
  gap2: { marginBlockEnd: { default: null, ':not(:last-child)': '0.5rem' } },
  gap1: { marginBlockEnd: { default: null, ':not(:last-child)': '0.25rem' } },
  fg: { color: c.fg },
  muted: { color: c.muted },
  tabular: { fontVariantNumeric: 'tabular-nums' },
  list: { margin: 0, listStyleType: 'none', padding: 0 },
  item: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', borderRadius: r.ctl, backgroundColor: c.bg, paddingInline: '0.5rem', paddingBlock: '0.25rem' },
  itemText: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  idx: { marginRight: '0.375rem', color: c.accent },
  pct: { flexShrink: 0, color: c.muted, fontVariantNumeric: 'tabular-nums' },
  row: { display: 'flex', alignItems: 'center', gap: '0.5rem', marginBlock: 0 },
  grow: { flex: 1 },
})
