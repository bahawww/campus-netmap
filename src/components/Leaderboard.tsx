import { ChevronRight, Trophy } from '../icons'
import { logArr, useLog, useMe } from '../collab'
import { ListRow } from './Row'
import { cn } from '../ui/cn'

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
    <details className="group mt-4 border-t border-line pt-3">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-body font-emphasis text-fg-muted select-none transition-colors duration-fast ease-out hover:text-fg">
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-subtle transition-transform duration-fast motion-reduce:transition-none group-open:rotate-90" />
        <Trophy aria-hidden="true" className="w-4 h-4 shrink-0 text-fg-muted" />
        <span>Leaderboard kontributor</span>
      </summary>
      {rows.length === 0 && <p className="my-2 text-caption leading-relaxed text-fg-muted">Belum ada perubahan tercatat.</p>}
      <ol className={cn('nm-divide-rule', 'my-2 list-none p-0')}>
        {rows.map((r, i) => (
          <ListRow
            key={r.name}
            as="li"
            className="py-2"
            leadWidth="1.5rem"
            lead={<span className="w-full text-right text-fg-muted tabular-nums text-caption">{i + 1}</span>}
            title={r.name === me ? `${r.name} (kamu)` : r.name}
            emphasis={r.name === me}
            meta={(
              <span className="mt-2 block h-1.5 rounded-pill bg-surface-subtle">
                <i className={cn('block h-full rounded-pill', r.name === me ? 'bg-action' : 'bg-series-warn')} style={{ width: `${(r.score / top) * 100}%` }} />
              </span>
            )}
            trail={<><span className="font-emphasis">{r.score}</span> item</>}
            trailSub={`${r.edits} edit`}
          />
        ))}
      </ol>
      <p className="my-2 text-caption leading-relaxed text-fg-muted">Fitur sementara. Dihitung dari log perubahan terbaru saja.</p>
    </details>
  )
}
