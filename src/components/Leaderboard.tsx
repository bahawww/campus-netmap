import * as stylex from '@stylexjs/stylex'
import { Trophy } from '../icons'
import { logArr, useLog, useMe } from '../collab'
import { c } from '../styles/app.stylex'
import { fw, t, withClass } from '../styles/ui'
import { kit } from '../styles/kit'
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
    <details {...stylex.props(kit.section)}>
      <summary {...stylex.props(kit.summary)}>
        <Trophy aria-hidden="true" {...stylex.props(s.icon)} />
        <span>Leaderboard kontributor</span>
      </summary>
      {rows.length === 0 && <p {...stylex.props(kit.hint, s.hintGap)}>Belum ada perubahan tercatat.</p>}
      <ol {...withClass('nm-divide-rule', stylex.props(s.list))}>
        {rows.map((r, i) => (
          <ListRow
            key={r.name}
            as="li"
            xstyle={s.rowPad}
            leadWidth="1.5rem"
            lead={<span {...stylex.props(s.rank, t.caption)}>{i + 1}</span>}
            title={r.name === me ? `${r.name} (kamu)` : r.name}
            emphasis={r.name === me}
            meta={(
              <span {...stylex.props(s.track)}>
                <i {...stylex.props(s.bar, r.name === me ? s.barMe : s.barOther)} style={{ width: `${(r.score / top) * 100}%` }} />
              </span>
            )}
            trail={<><span {...stylex.props(fw.title)}>{r.score}</span> item</>}
            trailSub={`${r.edits} edit`}
          />
        ))}
      </ol>
      <p {...stylex.props(kit.hint, s.hintGap)}>Fitur sementara. Dihitung dari log perubahan terbaru saja.</p>
    </details>
  )
}

const s = stylex.create({
  icon: { width: '1rem', height: '1rem', flexShrink: 0, color: c.muted },
  hintGap: { marginBlock: '0.375rem' },
  list: { marginBlock: '0.5rem', listStyleType: 'none', padding: 0 },
  rowPad: { paddingBlock: '0.5rem' },
  rank: { width: '100%', textAlign: 'right', color: c.muted, fontVariantNumeric: 'tabular-nums' },
  track: { marginTop: '0.375rem', display: 'block', height: '0.375rem', borderRadius: 'calc(infinity * 1px)', backgroundColor: c.surface2 },
  bar: { display: 'block', height: '100%', borderRadius: 'calc(infinity * 1px)' },
  barMe: { backgroundColor: c.accentFill },
  barOther: { backgroundColor: 'var(--color-chart-2)' },
})
