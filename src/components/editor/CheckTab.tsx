import { useIssues, type Issue } from '../../checks'
import { fixKind, ipFixes } from '../../checkFixes'
import { useDataStore } from '../../dataStore'
import { useRenameFocus } from '../../inspActions'
import { Button } from '@astryxdesign/core/Button'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../../styles/app.stylex'
import { t } from '../../styles/ui'
import { kit } from '../../styles/kit'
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
      <h2 {...stylex.props(kit.h2)}>Periksa denah ({issues.length})</h2>
      {!issues.length ? (
        <p {...stylex.props(kit.hint, s.ok)}>
          <CheckCircle2 aria-hidden="true" {...stylex.props(s.icon, s.success)} />
          <span>Tidak ada masalah ditemukan.</span>
        </p>
      ) : (
        <p {...stylex.props(kit.hint)}>Klik untuk membuka objeknya.</p>
      )}
      {[{ sev: 'err', title: 'Perlu diperbaiki' }, { sev: 'warn', title: 'Saran' }].map(({ sev, title }) => {
        const list = issues.filter((x) => x.sev === sev)
        if (!list.length) return null
        return (
          <section key={sev}>
            <h3 {...stylex.props(kit.h3, s.h3)}>{title} ({list.length})</h3>
            <ul {...stylex.props(s.list, t.caption)}>
              {list.map((x, i) => {
                const b = data.buildings.find((y) => y.id === x.bid)
                return (
                  <li key={x.key} {...stylex.props(s.item, i < list.length - 1 && s.divide)}>
                    <button
                      type="button"
                      {...stylex.props(s.open)}
                      onClick={() => goTo(x.bid, x.level, x.ids)}
                    >
                      {x.sev === 'err'
                        ? <CircleAlert {...stylex.props(s.glyph, s.error)} aria-label="Perlu diperbaiki" />
                        : <TriangleAlert {...stylex.props(s.glyph, s.warning)} aria-label="Saran" />}
                      <span {...stylex.props(s.text)}>
                        <span {...stylex.props(s.fg)}>{x.text}</span>
                        <small {...stylex.props(s.where, t.micro)}>{b?.name}, {b?.floors.find((f) => f.level === x.level)?.name ?? x.level}</small>
                      </span>
                    </button>
                    {fixKind(x.key) && (
                      <Button label={`Perbaiki: ${x.text}`} variant="secondary" size="sm" xstyle={s.fix} tooltip={fixKind(x.key) === 'ip' ? 'Ganti dengan IP bebas di subnet lantainya' : 'Buka ruangan dan isi namanya'} onClick={() => fix(x)}>Perbaiki</Button>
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

const s = stylex.create({
  ok: { display: 'flex', alignItems: 'center', gap: '0.375rem' },
  icon: { width: '1rem', height: '1rem', flexShrink: 0 },
  success: { color: c.success },
  h3: { marginTop: '1rem' },
  // divide-y: garis hanya di bawah baris yang bukan terakhir (warna di semua sisi, seperti Tailwind)
  list: { margin: 0, listStyleType: 'none', overflow: 'hidden', borderRadius: r.ctl, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.bg, padding: 0 },
  item: { display: 'flex', alignItems: 'center' },
  divide: { borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: c.border },
  open: {
    display: 'flex', minWidth: 0, flex: 1, cursor: 'pointer', gap: '0.5rem', paddingInline: '0.625rem', paddingBlock: '0.5rem', textAlign: 'left',
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', transitionDuration: motion.fast, transitionTimingFunction: 'cubic-bezier(.4,0,.2,1)',
    outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent },
  },
  glyph: { marginTop: 1, width: '1rem', height: '1rem', flex: 'none' },
  error: { color: c.error },
  warning: { color: c.warning },
  text: { minWidth: 0 },
  fg: { color: c.fg },
  where: { marginTop: '0.125rem', display: 'block', color: c.muted },
  fix: { marginRight: '0.5rem', minHeight: { default: null, [bp.coarse]: '2.75rem' } },
})
