import { Trophy } from '../icons'
import { logArr, useLog, useMe } from '../collab'
import { cx, hint, section, summary } from '../ui'
import { ListRow } from './Row'

// Skor = jumlah item yang diubah per orang, dihitung dari log perubahan (maks. ±500 entri terakhir, "N item" dihitung N; seret beruntun sudah digabung jadi satu baris).
const items = (x: string) => Number(/ (\d+) item$/.exec(x)?.[1] ?? 1)

export default function Leaderboard() {
  useLog((s) => s.log) // langganan: render ulang tiap log berubah
  const me = useMe((s) => s.name)
  const rows = (() => {
    const m = new Map<string, { score: number; edits: number }>()
    for (const l of logArr.toArray()) {
      if (l.u === 'server') continue // baris dari validator server, bukan kontribusi
      const r = m.get(l.u) ?? { score: 0, edits: 0 }
      r.score += items(l.x); r.edits++
      m.set(l.u, r)
    }
    return [...m].map(([name, r]) => ({ name, ...r })).sort((a, b) => b.score - a.score || b.edits - a.edits)
  })()
  const top = rows[0]?.score || 1
  return (
    <details className={section}>
      <summary className={summary}>
        <Trophy aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />
        <span>Leaderboard kontributor</span>
      </summary>
      {rows.length === 0 && <p className={cx(hint, 'my-1.5')}>Belum ada perubahan tercatat.</p>}
      <ol className="my-2 list-none divide-rule p-0">
        {rows.map((r, i) => (
          <ListRow
            key={r.name}
            as="li"
            className="py-2"
            leadWidth="1.5rem"
            lead={<span className="w-full text-right text-caption text-(--color-muted) tabular-nums">{i + 1}</span>}
            title={r.name === me ? `${r.name} (kamu)` : r.name}
            emphasis={r.name === me}
            meta={(
              <span className="mt-1.5 block h-1.5 rounded-full bg-(--color-surface-2)">
                <i className={cx('block h-full rounded-full', r.name === me ? 'bg-(--color-accent-fill)' : 'bg-(--color-chart-2)')} style={{ width: `${(r.score / top) * 100}%` }} />
              </span>
            )}
            trail={<><span className="font-title">{r.score}</span> item</>}
            trailSub={`${r.edits} edit`}
          />
        ))}
      </ol>
      <p className={cx(hint, 'my-1.5')}>Fitur sementara. Dihitung dari log perubahan terbaru saja.</p>
    </details>
  )
}
