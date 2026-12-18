import { useIssues, type Issue } from '../../checks'
import { fixKind, ipFixes } from '../../checkFixes'
import { useDataStore } from '../../dataStore'
import { useRenameFocus } from '../../inspActions'
import { Button } from '../../ui'
import { cn } from '../../ui/cn'
import { CheckCircle2, CircleAlert, TriangleAlert } from '../../icons'
import { type EditorCtx } from './ctx'

export default function CheckTab({ ctx }: { ctx: EditorCtx }) {
  const { data, goTo } = ctx
  const issues = useIssues((s) => s.issues)
  // IP: langsung diganti IP bebas (satu undo); nama: buka objeknya lalu fokus ke isian nama
  const fix = (x: Issue) => {
    if (fixKind(x.key) === 'ip') return useDataStore.getState().updateDevices(ipFixes(data, x))
    goTo(x.bid, x.level, x.ids)
    useRenameFocus.getState().request()
  }
  return (
    <>
      <h2 className="text-caption mt-5 mb-2 font-title text-fg">Periksa denah ({issues.length})</h2>
      {!issues.length ? (
        <p className="flex items-center gap-2 text-caption leading-relaxed text-muted">
          <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0 text-success" />
          <span>Tidak ada masalah ditemukan.</span>
        </p>
      ) : (
        <p className="text-caption leading-relaxed text-muted">Klik untuk membuka objeknya.</p>
      )}
      {[{ sev: 'err', title: 'Perlu diperbaiki' }, { sev: 'warn', title: 'Saran' }].map(({ sev, title }) => {
        const list = issues.filter((x) => x.sev === sev)
        if (!list.length) return null
        return (
          <section key={sev}>
            <h3 className="text-caption mb-1 font-title text-muted mt-4">{title} ({list.length})</h3>
            <ul className="m-0 list-none overflow-hidden rounded-ctl border border-border bg-bg p-0 text-caption">
              {list.map((x, i) => {
                const b = data.buildings.find((y) => y.id === x.bid)
                return (
                  <li key={x.key} className={cn('flex items-center', i < list.length - 1 && 'border-b border-border')}>
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 cursor-pointer gap-2 px-3 py-2 text-left hover:bg-surface transition-colors duration-fast focus-visible:outline-2 focus-visible:outline-accent"
                      onClick={() => goTo(x.bid, x.level, x.ids)}
                    >
                      {x.sev === 'err'
                        ? <CircleAlert className="mt-px w-4 h-4 flex-none text-error" aria-label="Perlu diperbaiki" />
                        : <TriangleAlert className="mt-px w-4 h-4 flex-none text-warning" aria-label="Saran" />}
                      <span className="min-w-0">
                        <span className="text-fg">{x.text}</span>
                        <small className="block text-muted text-micro" style={{ marginTop: 2 }}>{b?.name}, {b?.floors.find((f) => f.level === x.level)?.name ?? x.level}</small>
                      </span>
                    </button>
                    {fixKind(x.key) && (
                      <>
                        <span id={`fix-${sev}-${i}`} hidden>Perbaiki: {x.text}</span>
                        <Button label="Perbaiki" aria-labelledby={`fix-${sev}-${i}`} variant="secondary" size="sm" className="mr-2 coarse:min-h-11" tooltip={fixKind(x.key) === 'ip' ? 'Ganti dengan IP bebas di subnet lantainya' : 'Buka ruangan dan isi namanya'} onClick={() => fix(x)} />
                      </>
                    )}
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
