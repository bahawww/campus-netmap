import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { Kbd } from '@astryxdesign/core/Kbd'
import { ArrowLeft, CheckCircle2, CircleAlert, Search } from '../../icons'
import { useIssues } from '../../checks'
import { useEditor } from '../../editorStore'
import { useEditorLayers } from '../../editorLayers'
import { resetLayers, setLayer } from '../../editorLayerActions'
import { cx } from '../../ui'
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
    <section aria-label="Lapisan" className="flex h-full min-h-0 flex-col text-body">
      {view === 'issues' ? (
        <>
          <header className="flex h-10 shrink-0 items-center gap-1 border-b border-(--color-border) px-2">
            <button type="button" onClick={() => setView('tree')} className="flex h-7 cursor-pointer items-center gap-1.5 rounded-ctl px-1.5 text-caption text-(--color-fg) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent) pointer-coarse:min-h-11">
              <ArrowLeft aria-hidden className="size-4" /> Lapisan
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2"><CheckTab ctx={ctx} /></div>
        </>
      ) : (
        <>
          <header className="flex h-10 shrink-0 items-center gap-2 px-3">
            <h2 className="m-0 min-w-0 flex-1 truncate font-title text-caption text-(--color-fg)" title={bmode ? 'Gedung' : `Lapisan · ${building.name}, ${floorName}`}>
              {bmode ? 'Gedung' : <>Lapisan <span className="text-(--color-muted)">· {floorName}</span></>}
            </h2>
            <span className="shrink-0 font-mono text-micro tabular-nums text-(--color-muted)" title={bmode ? 'jumlah gedung' : 'objek di lantai ini'}>{bmode ? data.buildings.length : objCount}</span>
          </header>
          {!bmode && (
            <label className="mx-2 mb-1.5 flex h-8 shrink-0 items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-bg) px-2 focus-within:outline-2 focus-within:outline-(--color-accent) pointer-coarse:h-11">
              <Search aria-hidden className="size-4 shrink-0 text-(--color-muted)" />
              <input
                ref={searchRef}
                type="search"
                aria-label="Cari ruangan, perangkat, IP di semua gedung"
                aria-keyshortcuts="/"
                placeholder="Cari ruangan, perangkat, IP"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery('') } }}
                className="min-w-0 flex-1 bg-transparent text-caption text-(--color-fg) outline-none placeholder:text-(--color-subtle)"
              />
              {!query && <Kbd keys="/" />}
            </label>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-2">
            {q && !bmode && !nodes.length
              ? <p className="px-2 py-3 text-caption text-(--color-muted)">Tidak ada yang cocok di semua gedung.</p>
              : <Tree label={bmode ? 'Daftar gedung' : q ? 'Hasil cari' : `Objek ${floorName}`} nodes={nodes} selected={selected} onActivate={activate} onToggle={(n) => toggle(n.key)} onEye={bmode || q ? undefined : onEye} onLock={bmode || q ? undefined : onLock} />}
          </div>
          {/* desktop: daftar masalah pindah ke chip di bilah atas */}
          {!noCheck && (
          <button
              type="button"
              onClick={() => setView('issues')}
              className={cx(
                'flex h-9 shrink-0 cursor-pointer items-center gap-2 border-t border-(--color-border) px-3 text-left text-caption hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--color-accent) pointer-coarse:h-11',
                issues.length ? (errs ? 'text-(--color-error)' : 'text-(--color-warning)') : 'text-(--color-muted)',
              )}
            >
              {issues.length ? <CircleAlert aria-hidden className="size-4 shrink-0" /> : <CheckCircle2 aria-hidden className="size-4 shrink-0 text-(--color-success)" />}
              <span className="min-w-0 flex-1 truncate">{issues.length ? <>Periksa denah · <span className="tabular-nums">{issues.length}</span> masalah</> : 'Denah bersih'}</span>
            </button>
          )}
        </>
      )}
    </section>
  )
}
