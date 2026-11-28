import { cx, h2, h3, hint } from '../../ui'
import { CircleAlert, TriangleAlert } from 'lucide-react'
import { type EditorCtx } from './ctx'

export default function CheckTab({ ctx }: { ctx: EditorCtx }) {
  const { data, issues, goTo } = ctx
  return (
    <>
      <h2 className={h2}>Periksa denah ({issues.length})</h2>
      {!issues.length ? <p className={hint}>Tidak ada masalah ditemukan. 👍</p> : <p className={hint}>Klik untuk membuka objeknya.</p>}
      {[{ sev: 'err', title: 'Perlu diperbaiki' }, { sev: 'warn', title: 'Saran' }].map(({ sev, title }) => {
        const list = issues.filter((x) => x.sev === sev)
        if (!list.length) return null
        return (
          <section key={sev}>
            <h3 className={cx(h3, 'mt-4')}>{title} ({list.length})</h3>
            <ul className="m-0 list-none divide-y divide-slate-100 overflow-hidden rounded-lg bg-white p-0 text-xs shadow-xs ring-1 ring-slate-200">
              {list.map((x) => {
                const b = data.buildings.find((y) => y.id === x.bid)
                return (
                  <li key={x.key}>
                    <button type="button" className="flex w-full cursor-pointer gap-2 px-2.5 py-2 text-left transition-colors hover:bg-slate-50" onClick={() => goTo(x.bid, x.level, x.ids)}>
                      {x.sev === 'err' ? <CircleAlert className="mt-px size-4 flex-none text-(--color-error)" aria-label="Perlu diperbaiki" /> : <TriangleAlert className="mt-px size-4 flex-none text-(--color-warning)" aria-label="Saran" />}
                      <span className="min-w-0"><span className="text-slate-800">{x.text}</span>
                      <small className="mt-0.5 block text-[11px] text-slate-500">{b?.name}, {b?.floors.find((f) => f.level === x.level)?.name ?? x.level}</small></span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </>
  )
}
