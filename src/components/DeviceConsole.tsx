// Konsol (Terminal web F, tahap 1): tombol diagnosis baca saja di kiri, keluaran di panel gelap. Tidak ada input bebas maupun shell.
import { useEffect, useRef, useState } from 'react'
import { Badge } from '@astryxdesign/core/Badge'
import { Theme } from '@astryxdesign/core/theme'
import { defaultThemeSlug, themes } from '../astryx-themes'
import { Button } from '@astryxdesign/core/Button'
import { radiusVars, spacingVars, colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useMe } from '../collab'
import { Play } from '../icons'
import { authed } from '../live'
import { ROLE } from '../account/roles'
import { mq } from '../styles/app.stylex'
import { unit } from '../format'

interface Command { id: string; label: string; line: string }
interface Info { ip: string; commands: Command[]; history: { t: number; user: string; detail: string }[] }
interface Entry { key: number; line: string; output: string; ok: boolean | null; ms?: number }

const hm = (t: number) => new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t)

export function DeviceConsole({ id, name }: { id: string; name: string }) {
  const [info, setInfo] = useState<Info | null>(null)
  const [error, setError] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [busy, setBusy] = useState(false)
  const [started] = useState(() => Date.now())
  const me = useMe()
  const screen = useRef<HTMLDivElement>(null)
  const url = `/api/console/${encodeURIComponent(id)}`

  const load = () => fetch(url).then(authed).then(async (r) => {
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${r.status}`)
    setInfo((await r.json()) as Info)
    setError('')
  }).catch((e: Error) => setError(e.message))
  useEffect(() => { void load() }, [url]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = screen.current; if (el) el.scrollTop = el.scrollHeight }, [entries])

  const run = async (c: Command) => {
    const key = Date.now()
    setBusy(true)
    setEntries((e) => [...e, { key, line: c.line, output: 'menjalankan…', ok: null }])
    const done = (p: Partial<Entry>) => setEntries((e) => e.map((x) => (x.key === key ? { ...x, ...p } : x)))
    try {
      const r = authed(await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ command: c.id }) }))
      const v = (await r.json()) as { ok?: boolean; output?: string; ms?: number; error?: string }
      done(r.ok ? { ok: !!v.ok, output: v.output ?? '', ms: v.ms } : { ok: false, output: v.error ?? `HTTP ${r.status}` })
    } catch { done({ ok: false, output: 'Server tidak bisa dihubungi.' }) }
    setBusy(false)
    void load()
  }

  if (error) return <p role="alert" {...stylex.props(s.alert)}>Konsol tidak bisa dibuka: {error}</p>

  return (
    <div {...stylex.props(s.grid)}>
      <section {...stylex.props(s.side)} aria-label="Diagnosis cepat">
        <div>
          <h2 {...stylex.props(s.h)}>Diagnosis cepat</h2>
          <p {...stylex.props(s.hint)}>Perintah baca saja, dijalankan dari server Campus NetMap.</p>
        </div>
        <ul {...stylex.props(s.commands)}>
          {info?.commands.map((c) => (
            <li key={c.id} {...stylex.props(s.item)}>
              <button type="button" disabled={busy} onClick={() => void run(c)} {...stylex.props(s.command)}>
                <Play aria-hidden="true" {...stylex.props(s.play)} />
                <span {...stylex.props(s.commandText)}>
                  <span {...stylex.props(s.label)}>{c.label}</span>
                  <span {...stylex.props(s.line)}>{c.line}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {info && !info.commands.length && <p {...stylex.props(s.hint)}>Perangkat ini belum punya alamat IP yang sah.</p>}
        {!!info?.history.length && (
          <div {...stylex.props(s.history)}>
            <h3 {...stylex.props(s.h3)}>Perintah tadi</h3>
            <ul {...stylex.props(s.past)}>
              {info.history.map((h, i) => <li key={i} {...stylex.props(s.pastRow)}><span {...stylex.props(s.time)}>{hm(h.t)}</span><span {...stylex.props(s.line)}>{h.detail}</span><span {...stylex.props(s.time)}>{h.user}</span></li>)}
            </ul>
          </div>
        )}
      </section>

      {/* Panel terminal selalu gelap, di tema apa pun: tema Astryx bersarang bermode dark */}
      <Theme theme={themes[defaultThemeSlug]} mode="dark">
      <section {...stylex.props(s.term)} aria-label={`Keluaran konsol ${name}`}>
        <header {...stylex.props(s.termHead)}>
          <span {...stylex.props(s.termName)}>{name} · {info?.ip || 'tanpa IP'}</span>
          <Badge label="Baca saja" />
          {entries.length > 0 && <Button size="sm" variant="ghost" label="Bersihkan" isDisabled={busy} onClick={() => setEntries([])} />}
        </header>
        <div ref={screen} role="log" aria-live="polite" aria-busy={busy} tabIndex={0} {...stylex.props(s.screen)}>
          {!entries.length && <p {...stylex.props(s.dim)}>Pilih perintah untuk melihat keluarannya di sini.</p>}
          {entries.map((e) => (
            <div key={e.key}>
              <p {...stylex.props(s.prompt)}>$ {e.line}</p>
              <pre {...stylex.props(s.out, e.ok === false && s.bad, e.ok === null && s.dim)}>{e.output}</pre>
              {e.ms !== undefined && <p {...stylex.props(s.dim)}>{e.ok ? 'selesai' : 'gagal'} dalam {unit(e.ms / 1000, 'detik', 1)}</p>}
            </div>
          ))}
        </div>
        <footer {...stylex.props(s.foot)}>
          Sesi milik {me.name} ({me.role ? ROLE[me.role].label : ''}) · semua perintah masuk log audit · Mulai {hm(started)} · {entries.length} perintah
        </footer>
      </section>
      </Theme>
    </div>
  )
}

const MONO = 'var(--font-mono)'
const s = stylex.create({
  grid: { display: 'grid', gap: spacingVars['--spacing-3'], gridTemplateColumns: { default: 'minmax(220px, 260px) minmax(0, 1fr)', [mq.phone]: 'minmax(0, 1fr)' }, alignItems: 'start' },
  alert: { margin: 0, color: 'var(--color-error)' },
  side: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-3'], minWidth: 0 },
  h: { margin: 0, fontSize: 'var(--text-body-lg)', fontWeight: 'var(--font-weight-title)', color: colorVars['--color-text-primary'] },
  h3: { margin: 0, fontSize: 'var(--text-micro)', fontWeight: 'var(--font-weight-title)', color: colorVars['--color-text-secondary'] },
  hint: { margin: 0, fontSize: 'var(--text-micro)', color: colorVars['--color-text-secondary'] },
  // Ponsel: perintah jadi chip yang digulir ke samping, keluaran memakai lebar penuh
  commands: { margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: { default: 'column', [mq.phone]: 'row' }, gap: spacingVars['--spacing-1'], overflowX: 'auto' },
  item: { flexShrink: 0 },
  command: {
    display: 'flex', width: '100%', gap: spacingVars['--spacing-2'], alignItems: 'center', textAlign: 'left', font: 'inherit', cursor: { default: 'pointer', ':disabled': 'default' },
    minHeight: 44, paddingBlock: spacingVars['--spacing-1'], paddingInline: spacingVars['--spacing-2'], color: colorVars['--color-text-primary'],
    borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], borderRadius: radiusVars['--radius-element'],
    backgroundColor: { default: colorVars['--color-background-surface'], ':hover:not(:disabled)': colorVars['--color-background-muted'] },
    opacity: { default: 1, ':disabled': 0.55 }, outlineColor: colorVars['--color-accent'],
  },
  play: { width: 14, height: 14, flexShrink: 0, color: colorVars['--color-accent'] },
  commandText: { display: 'flex', flexDirection: 'column', minWidth: 0 },
  label: { fontSize: 'var(--text-caption)', whiteSpace: { default: null, [mq.phone]: 'nowrap' } },
  line: { display: { default: 'block', [mq.phone]: 'none' }, fontFamily: MONO, fontSize: 'var(--text-micro)', color: colorVars['--color-text-secondary'], overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 },
  history: { display: { default: 'flex', [mq.phone]: 'none' }, flexDirection: 'column', gap: spacingVars['--spacing-1'] },
  past: { margin: 0, padding: 0, listStyle: 'none' },
  pastRow: { display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) auto', gap: spacingVars['--spacing-2'], alignItems: 'baseline', paddingBlock: 2 },
  time: { fontSize: 'var(--text-micro)', color: colorVars['--color-text-secondary'], fontVariantNumeric: 'tabular-nums' },
  term: { display: 'flex', flexDirection: 'column', minWidth: 0, borderRadius: radiusVars['--radius-container'], overflow: 'hidden', borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], backgroundColor: colorVars['--color-background-body'], color: colorVars['--color-text-primary'], colorScheme: 'dark' },
  termHead: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'], paddingBlock: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-3'], borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: colorVars['--color-border'] },
  termName: { flex: 1, minWidth: 0, fontFamily: MONO, fontSize: 'var(--text-micro)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  screen: { height: { default: 420, [mq.phone]: '50dvh' }, overflow: 'auto', padding: spacingVars['--spacing-3'], fontFamily: MONO, fontSize: 'var(--text-micro)', lineHeight: 1.6, outlineColor: colorVars['--color-accent'], outlineOffset: -2 },
  prompt: { margin: 0, color: colorVars['--color-accent'], fontWeight: 'var(--font-weight-title)', overflowWrap: 'anywhere' },
  out: { margin: 0, fontFamily: MONO, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
  bad: { color: 'var(--color-error)' },
  dim: { margin: 0, color: colorVars['--color-text-secondary'] },
  foot: { paddingBlock: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-3'], borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border'], fontSize: 'var(--text-micro)', color: colorVars['--color-text-secondary'] },
})
