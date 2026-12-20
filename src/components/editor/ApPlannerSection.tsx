import { useEffect, useRef, useState } from 'react'
import { applyPlannedAps, buildApPlanPreview, DEFAULT_MAX_NEW, DEFAULT_TARGET_DEAD_PCT, useApPlanner } from '../../apPlanner'
import { useApPlannerOpen } from '../../apPlannerActions'
import { DEFAULT_TX } from '../../coverage'
import { useMapStore } from '../../store'
import { Button } from '../../ui'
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
    <div ref={ref} className="flex flex-col gap-2">
        <PropRow label="Maks AP baru"><NumScrub label="" ariaLabel="Maks AP baru" value={maxNew} min={1} max={20} onCommit={setMaxNew} /></PropRow>
        <PropRow label="Area mati ≤"><NumScrub label="" ariaLabel="Target area tanpa sinyal (%)" value={targetDeadPct} min={0} max={100} unit="%" onCommit={setTargetDeadPct} /></PropRow>
        <PropRow label="Daya pancar"><NumScrub label="" ariaLabel="Daya pancar (dBm)" value={txPower} min={0} max={30} unit="dBm" onCommit={setTxPower} /></PropRow>
        <Button className="coarse:min-h-11" label="Hitung" variant="secondary" size="sm" width="100%" onClick={runPlan} />

        {activePreview && (
          <div className="rounded-control bg-surface p-3">
            <p className="text-caption font-emphasis text-fg tabular-nums not-last:mb-2">
              Area tanpa sinyal {Math.round(activePreview.result.deadBefore)}% menjadi {Math.round(activePreview.result.deadAfter)}%
            </p>
            {activePreview.result.timedOut && (
              <p className="text-caption leading-relaxed text-fg-muted not-last:mb-2">Batas waktu hitung tercapai; hasil terbaik sementara ditampilkan.</p>
            )}
            {activePreview.items.length > 0 ? (
              <>
                <ol className="m-0 list-none p-0 text-caption">
                  {activePreview.items.map((it, idx) => (
                    <li key={it.name} className="flex items-center justify-between gap-2 rounded-inset bg-surface-subtle px-2 py-1 not-last:mb-1">
                      <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-fg">
                        <span className="mr-2 text-interactive tabular-nums">{idx + 1}.</span>
                        <span className="font-emphasis">{it.name}</span>
                        {it.room && <span className="text-fg-muted">, {it.room}</span>}
                      </span>
                      <span className="shrink-0 text-fg-muted tabular-nums text-caption">
                        {Math.round(it.deadPct)}%
                      </span>
                    </li>
                  ))}
                </ol>
                <div className="flex items-center gap-2 my-0">
                  <Button label={`Terapkan ${activePreview.items.length} AP`} variant="primary" size="sm" className="min-w-0 flex-1" onClick={applyPlan} />
                  <Button className="coarse:min-h-11" label="Batal" variant="secondary" size="sm" onClick={clear} />
                </div>
              </>
            ) : (
              <>
                <p className="text-caption leading-relaxed text-fg-muted not-last:mb-2">
                  {activePreview.result.deadBefore <= targetDeadPct
                    ? 'Target sinyal sudah tercapai tanpa AP baru.'
                    : 'Tidak ada titik kandidat AP di ruangan atau koridor lantai ini.'}
                </p>
                <Button className="coarse:min-h-11" label="Batal" variant="secondary" size="sm" width="100%" onClick={clear} />
              </>
            )}
          </div>
        )}
    </div>
  )
}
