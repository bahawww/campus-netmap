import { logArr, useLog, useMe } from '../collab'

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
    <details className="data">
      <summary>🏆 Leaderboard kontributor <span className="lb-tag">sementara</span></summary>
      {rows.length === 0 && <p className="hint">Belum ada perubahan tercatat.</p>}
      <ol className="lb">
        {rows.map((r, i) => (
          <li key={r.name} className={r.name === me ? 'me' : ''}>
            <div className="lb-row"><span>{MEDAL[i] ?? `${i + 1}.`} <b>{r.name}</b>{r.name === me ? ' (kamu)' : ''}</span><span>{r.score} item · {r.edits} edit</span></div>
            <div className="lb-bar"><i style={{ width: `${(r.score / top) * 100}%` }} /></div>
          </li>
        ))}
      </ol>
      <p className="hint">Fitur sementara. Dihitung dari log perubahan terbaru saja.</p>
    </details>
  )
}
