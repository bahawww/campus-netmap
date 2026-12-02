import { useEffect, useRef, useState } from 'react'
import { applyPlannedAps, buildApPlanPreview, DEFAULT_MAX_NEW, DEFAULT_TARGET_DEAD_PCT, useApPlanner } from '../../apPlanner'
import { useApPlannerOpen } from '../../apPlannerActions'
import { DEFAULT_TX } from '../../coverage'
import { useMapStore } from '../../store'
import { cx, grid2, hint, input, label as labelCls, row, section, summary } from '../../ui'
import { Button } from '../ui/Button'
import { toast } from '../ui/Toast'
import type { EditorCtx } from './ctx'

const clamp = (v: number, lo: number, hi: number, fallback: number) =>
  Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback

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

  const detailsRef = useRef<HTMLDetailsElement>(null)
  const firstInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!want) return
    if (detailsRef.current) {
      detailsRef.current.open = true
      detailsRef.current.scrollIntoView({ block: 'nearest' })
    }
    firstInputRef.current?.focus()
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
    <details ref={detailsRef} className={section}>
      <summary className={summary}>Rencana AP otomatis</summary>
      <div className="mt-2 space-y-2">
        <div className={grid2}>
          <label className={labelCls}>
            Maks AP baru
            <input
              ref={firstInputRef}
              type="number"
              min={1}
              max={20}
              step={1}
              value={maxNew}
              onChange={(e) => setMaxNew(Number(e.target.value))}
              className={input}
            />
          </label>
          <label className={labelCls}>
            Target area tanpa sinyal ≤ %
            <input
              type="number"
              min={0}
              max={100}
              step={1}
              value={targetDeadPct}
              onChange={(e) => setTargetDeadPct(Number(e.target.value))}
              className={input}
            />
          </label>
        </div>
        <label className={labelCls}>
          Daya pancar (dBm)
          <input
            type="number"
            min={0}
            max={30}
            step={1}
            value={txPower}
            onChange={(e) => setTxPower(Number(e.target.value))}
            className={input}
          />
        </label>
        <Button type="button" variant="secondary" size="sm" className="w-full" onClick={runPlan}>
          Hitung
        </Button>

        {activePreview && (
          <div className="space-y-2 rounded-ctl bg-(--color-surface) p-2.5">
            <p className="text-caption font-title text-(--color-fg) tabular-nums">
              Area tanpa sinyal {Math.round(activePreview.result.deadBefore)}% → {Math.round(activePreview.result.deadAfter)}%
            </p>
            {activePreview.result.timedOut && (
              <p className={hint}>Batas waktu hitung tercapai; hasil terbaik sementara ditampilkan.</p>
            )}
            {activePreview.items.length > 0 ? (
              <>
                <ol className="m-0 list-none space-y-1 p-0 text-caption">
                  {activePreview.items.map((it, idx) => (
                    <li key={it.name} className="flex items-center justify-between gap-2 rounded-ctl bg-(--color-bg) px-2 py-1">
                      <span className="min-w-0 truncate text-(--color-fg)">
                        <span className="mr-1.5 font-mono text-(--color-accent) tabular-nums">{idx + 1}.</span>
                        <span className="font-title">{it.name}</span>
                        {it.room && <span className="text-(--color-muted)"> · {it.room}</span>}
                      </span>
                      <span className="shrink-0 font-mono text-micro text-(--color-muted) tabular-nums">
                        {Math.round(it.deadPct)}%
                      </span>
                    </li>
                  ))}
                </ol>
                <div className={cx(row, 'my-0')}>
                  <Button type="button" variant="primary" size="sm" className="flex-1" onClick={applyPlan}>
                    Terapkan {activePreview.items.length} AP
                  </Button>
                  <Button type="button" variant="secondary" size="sm" onClick={clear}>
                    Batal
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className={hint}>
                  {activePreview.result.deadBefore <= targetDeadPct
                    ? 'Target sinyal sudah tercapai tanpa AP baru.'
                    : 'Tidak ada titik kandidat AP di ruangan atau koridor lantai ini.'}
                </p>
                <Button type="button" variant="secondary" size="sm" className="w-full" onClick={clear}>
                  Batal
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </details>
  )
}
