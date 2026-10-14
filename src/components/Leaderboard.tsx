import { logArr, useLog, useMe } from '../collab'
import { cx, hint, section, summary } from '../ui'

// TEMPORARY: fitur sementara. Hapus file ini + <Leaderboard /> di EditorPanel.tsx + class .lb* di index.css kalau sudah tidak dipakai.
// Skor = jumlah item yang diubah per orang, dihitung dari log perubahan (maks. ±500 entri terakhir, "N item" dihitung N; seret beruntun sudah digabung jadi satu baris).
const MEDAL = ['🥇', '🥈', '🥉']
const items = (x: string) => Number(/ (\d+) item$/.exec(x)?.[1] ?? 1)

export default function Leaderboard() {
  useLog((s) => s.log) // langganan: render ulang tiap log berubah
  const me = useMe((s) => s.name)
  const rows = (() => {
    const m = new Map<string, { score: number; edits: number }>()
    for (const l of logArr.toArray()) {
      const r = m.get(l.u) ?? { score: 0, edits: 0 }
      r.score += items(l.x); r.edits++
      m.set(l.u, r)
    }
    return [...m].map(([name, r]) => ({ name, ...r })).sort((a, b) => b.score - a.score || b.edits - a.edits)
  })()
  const top = rows[0]?.score || 1
  return (
    <details className={section}>
      <summary className={summary}>🏆 Leaderboard kontributor <span className="ml-1 rounded-full border border-orange-500 px-1.5 text-[10px] font-bold text-orange-600">sementara</span></summary>
      {rows.length === 0 && <p className={cx(hint, 'my-1.5')}>Belum ada perubahan tercatat.</p>}
      <ol className="my-2 list-none space-y-1.5 p-0 text-[13px]">
        {rows.map((r, i) => (
          <li key={r.name}>
            <div className="flex justify-between gap-2"><span>{MEDAL[i] ?? `${i + 1}.`} <b>{r.name}</b>{r.name === me ? ' (kamu)' : ''}</span><span className="text-xs whitespace-nowrap text-slate-500">{r.score} item · {r.edits} edit</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-slate-100"><i className={cx('block h-full rounded-full', r.name === me ? 'bg-primary-600' : 'bg-orange-500')} style={{ width: `${(r.score / top) * 100}%` }} /></div>
          </li>
        ))}
      </ol>
      <p className={cx(hint, 'my-1.5')}>Fitur sementara. Dihitung dari log perubahan terbaru saja.</p>
    </details>
  )
}
