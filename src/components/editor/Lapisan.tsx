import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Kbd } from '@astryxdesign/core/Kbd'
import { ArrowLeft, CheckCircle2, CircleAlert, Search } from '../../icons'
import { useIssues } from '../../checks'
import { useEditor } from '../../editorStore'
import { useEditorLayers } from '../../editorLayers'
import { resetLayers, setLayer } from '../../editorLayerActions'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../styles/app.stylex'
import { fw, t, u } from '../../styles/ui'
import { type EditorCtx } from './ctx'
import CheckTab from './CheckTab'
import { Tree } from './lapisan/Tree'
import { GROUP_CATS, buildBuildingNodes, buildFloorNodes, buildSearchNodes, issueLevels, searchAll, type TNode } from './lapisan/model'
import { useCollapsed } from './lapisan/useCollapsed'

// Panel kiri: apa yang ada di lantai aktif. Pohon + cari + mata/gembok per grup + kaki Periksa.
export default function Lapisan({ ctx, noCheck }: { ctx: EditorCtx; noCheck?: boolean }) {
  const { data, building, level, bmode, selectedIds, select, setTool, goTo, setBuilding, query, setQuery, updateRoom, routeLinks, floorLinks } = ctx
  const issues = useIssues((s) => s.issues)
  const layers = useEditorLayers((s) => s.layers)
  const showDims = useEditor((s) => s.showDims)
  const toggleDims = useEditor((s) => s.toggleDims)
  const { collapsed, toggle } = useCollapsed()
  const [view, setView] = useState<'tree' | 'issues'>('tree')
  const searchRef = useRef<HTMLInputElement>(null)

  // `/` saat mengedit = fokus cari Lapisan; capture + stop agar pencarian mode lihat (DigitalTwin) tidak ikut jalan
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return
      e.preventDefault()
      e.stopPropagation()
      setView('tree')
      requestAnimationFrame(() => searchRef.current?.focus())
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const q = query.trim()
  const levels = useMemo(() => issueLevels(issues), [issues])
  const nodes = bmode
    ? buildBuildingNodes(data)
    : q
      ? buildSearchNodes(data, searchAll(data, q), { bid: building.id, level }, collapsed)
      : buildFloorNodes({ data, bid: building.id, level, rooms: ctx.rooms, devs: ctx.devs, floorLinks, crossLinks: ctx.crossLinks, floorDoors: ctx.floorDoors, lenOf: ctx.lenOf, scopeLabel: (l) => ctx.SCOPE[ctx.scopeOf(l)], devName: ctx.devName, totals: ctx.totals }, layers, levels, collapsed, showDims)
  const selected = new Set(bmode ? [building.id] : selectedIds)
  const objCount = ctx.rooms.length + ctx.devs.length + ctx.floorDoors.length + floorLinks.length + ctx.crossLinks.length
  const floorName = building.floors.find((f) => f.level === level)?.name ?? `Lantai ${level + 1}`

  const activate = (n: TNode, e: MouseEvent | KeyboardEvent) => {
    if (n.kind === 'group') return toggle(n.key)
    if (n.kind === 'building') return n.bid && setBuilding(n.bid)
    if (n.kind === 'cat' && n.cat) return setLayer(n.cat, { visible: !layers[n.cat].visible })
    if (n.kind === 'tool') {
      if (n.tool === 'tidy' || n.tool === 'straight') routeLinks(floorLinks.map((l) => l.id), n.tool === 'tidy' ? 'orth' : 'straight')
      else if (n.tool === 'dims') toggleDims()
      else if (n.tool === 'reset') resetLayers()
      return
    }
    if (!n.id) return
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      setTool('select')
      return select(selectedIds.includes(n.id) ? selectedIds.filter((x) => x !== n.id) : [...selectedIds, n.id])
    }
    goTo(n.bid ?? building.id, n.lv ?? level, [n.id])
  }
  const onEye = (n: TNode) => {
    const cats = n.kind === 'cat' && n.cat ? [n.cat] : n.group ? GROUP_CATS[n.group] : []
    cats.forEach((c) => setLayer(c, { visible: !!n.hidden }))
  }
  const onLock = (n: TNode) => {
    if (n.kind === 'room' && n.id) return updateRoom(n.id, { locked: !n.locked })
    const cats = n.kind === 'cat' && n.cat ? [n.cat] : n.group ? GROUP_CATS[n.group] : []
    cats.forEach((c) => setLayer(c, { locked: !n.locked }))
  }

  const errs = issues.filter((x) => x.sev === 'err').length
  return (
    <section aria-label="Lapisan" {...stylex.props(styles.root, t.body)}>
      {view === 'issues' ? (
        <>
          <header {...stylex.props(styles.headBack)}>
            {/* native: baris tombol kembali rapat 28 px; Button Astryx lebih lebar dan bergeser */}
            <button type="button" onClick={() => setView('tree')} {...stylex.props(styles.back, t.caption)}>
              <ArrowLeft aria-hidden size={16} /> Lapisan
            </button>
          </header>
          <div {...stylex.props(styles.issuesBody)}><CheckTab ctx={ctx} /></div>
        </>
      ) : (
        <>
          <header {...stylex.props(styles.head)}>
            <h2 {...stylex.props(styles.h2, u.truncate, fw.title, t.caption)} title={bmode ? 'Gedung' : `Lapisan · ${building.name}, ${floorName}`}>
              {bmode ? 'Gedung' : <>Lapisan <span {...stylex.props(styles.muted)}>· {floorName}</span></>}
            </h2>
            <span {...stylex.props(styles.count, t.micro)} title={bmode ? 'jumlah gedung' : 'objek di lantai ini'}>{bmode ? data.buildings.length : objCount}</span>
          </header>
          {!bmode && (
            <label {...stylex.props(styles.search)}>
              <Search aria-hidden {...stylex.props(styles.searchIcon)} />
              <input
                ref={searchRef}
                type="search"
                aria-label="Cari ruangan, perangkat, IP di semua gedung"
                aria-keyshortcuts="/"
                placeholder="Cari ruangan"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery('') } }}
                {...stylex.props(styles.searchInput, t.caption)}
              />
              {!query && <Kbd keys="/" />}
            </label>
          )}
          <div {...stylex.props(styles.scroll)}>
            {q && !bmode && !nodes.length
              ? <p {...stylex.props(styles.empty, t.caption)}>Tidak ada yang cocok di semua gedung.</p>
              : <Tree label={bmode ? 'Daftar gedung' : q ? 'Hasil cari' : `Objek ${floorName}`} nodes={nodes} selected={selected} onActivate={activate} onToggle={(n) => toggle(n.key)} onEye={bmode || q ? undefined : onEye} onLock={bmode || q ? undefined : onLock} />}
          </div>
          {/* desktop: daftar masalah pindah ke chip di bilah atas */}
          {!noCheck && (
          <button
              type="button"
              onClick={() => setView('issues')}
              {...stylex.props(styles.foot, t.caption, issues.length ? (errs ? styles.footErr : styles.footWarn) : styles.footOk)}
            >
              {issues.length ? <CircleAlert aria-hidden size={16} {...stylex.props(styles.shrink)} /> : <CheckCircle2 aria-hidden size={16} {...stylex.props(styles.shrink, styles.ok)} />}
              <span {...stylex.props(styles.footText, u.truncate)}>{issues.length ? <>Periksa denah · <span {...stylex.props(styles.tabular)}>{issues.length}</span> masalah</> : 'Denah bersih'}</span>
            </button>
          )}
        </>
      )}
    </section>
  )
}

const ring = { outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent } } as const

const styles = stylex.create({
  root: { display: 'flex', height: '100%', minHeight: 0, flexDirection: 'column' },
  headBack: { display: 'flex', height: '2.5rem', flexShrink: 0, alignItems: 'center', gap: '0.25rem', borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: c.border, paddingInline: '0.5rem' },
  back: {
    display: 'flex',
    height: '1.75rem',
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.5rem',
    borderRadius: r.pill,
    paddingInline: '0.5rem',
    color: c.fg,
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
    minHeight: { default: null, [bp.coarse]: '2.75rem' },
    ...ring,
  },
  issuesBody: { minHeight: 0, flex: 1, overflowY: 'auto', paddingInline: '0.5rem', paddingBottom: '0.5rem' },
  head: { display: 'flex', height: '2.5rem', flexShrink: 0, alignItems: 'center', gap: '0.5rem', paddingInline: '0.75rem' },
  h2: { margin: 0, minWidth: 0, flex: 1, color: c.fg },
  muted: { color: c.muted },
  count: { flexShrink: 0, fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums', color: c.muted },
  search: {
    marginInline: '0.5rem',
    marginBottom: '0.5rem',
    display: 'flex',
    height: { default: '2rem', [bp.coarse]: '2.75rem' },
    flexShrink: 0,
    alignItems: 'center',
    gap: '0.5rem',
    borderRadius: r.pill,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'transparent', // bentuk cari bilah atas: isian tersier tanpa garis
    backgroundColor: 'var(--fill-tertiary)',
    paddingInline: '0.5rem',
    outlineStyle: { default: null, ':focus-within': 'solid' },
    outlineWidth: { default: null, ':focus-within': 2 },
    outlineColor: { default: null, ':focus-within': c.accent },
  },
  searchIcon: { width: 16, height: 16, flexShrink: 0, color: c.muted },
  searchInput: { minWidth: 0, flex: 1, backgroundColor: 'transparent', color: c.fg, outlineStyle: 'none', '::placeholder': { color: c.subtle } },
  scroll: { minHeight: 0, flex: 1, overflowY: 'auto', paddingInline: '0.25rem', paddingBottom: '0.5rem' },
  empty: { paddingInline: '0.5rem', paddingBlock: '0.75rem', color: c.muted },
  foot: {
    display: 'flex',
    height: { default: '2.25rem', [bp.coarse]: '2.75rem' },
    flexShrink: 0,
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.5rem',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderColor: c.border,
    paddingInline: '0.75rem',
    textAlign: 'left',
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': -2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  footErr: { color: c.error },
  footWarn: { color: c.warning },
  footOk: { color: c.muted },
  shrink: { flexShrink: 0 },
  ok: { color: c.success },
  footText: { minWidth: 0, flex: 1 },
  tabular: { fontVariantNumeric: 'tabular-nums' },
})
