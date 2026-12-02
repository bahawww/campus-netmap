import { useIssues } from '../../checks'
import { CheckCircle2, CircleAlert, TriangleAlert } from '../../icons'
import { cx, h2, h3, hint } from '../../ui'
import { type EditorCtx } from './ctx'

export default function CheckTab({ ctx }: { ctx: EditorCtx }) {
  const { data, goTo } = ctx
  const issues = useIssues((s) => s.issues)
  return (
    <>
      <h2 className={h2}>Periksa denah ({issues.length})</h2>
      {!issues.length ? (
        <p className={cx(hint, 'flex items-center gap-1.5')}>
          <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-(--color-success)" />
          <span>Tidak ada masalah ditemukan.</span>
        </p>
      ) : (
        <p className={hint}>Klik untuk membuka objeknya.</p>
      )}
      {[{ sev: 'err', title: 'Perlu diperbaiki' }, { sev: 'warn', title: 'Saran' }].map(({ sev, title }) => {
        const list = issues.filter((x) => x.sev === sev)
        if (!list.length) return null
        return (
          <section key={sev}>
            <h3 className={cx(h3, 'mt-4')}>{title} ({list.length})</h3>
            <ul className="m-0 list-none divide-y divide-(--color-border) overflow-hidden rounded-ctl border border-(--color-border) bg-(--color-bg) p-0 text-caption">
              {list.map((x) => {
                const b = data.buildings.find((y) => y.id === x.bid)
                return (
                  <li key={x.key}>
                    <button
                      type="button"
                      className="flex w-full cursor-pointer gap-2 px-2.5 py-2 text-left transition-colors duration-(--motion-dur-fast) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent)"
                      onClick={() => goTo(x.bid, x.level, x.ids)}
                    >
                      {x.sev === 'err'
                        ? <CircleAlert className="mt-px size-4 flex-none text-(--color-error)" aria-label="Perlu diperbaiki" />
                        : <TriangleAlert className="mt-px size-4 flex-none text-(--color-warning)" aria-label="Saran" />}
                      <span className="min-w-0">
                        <span className="text-(--color-fg)">{x.text}</span>
                        <small className="mt-0.5 block text-micro text-(--color-muted)">{b?.name}, {b?.floors.find((f) => f.level === x.level)?.name ?? x.level}</small>
                      </span>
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
