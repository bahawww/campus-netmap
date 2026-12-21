import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { Kbd } from '../../ui'
import { useMapStore } from '../../store'
import { ArrowLeft, CheckCircle2, CircleAlert, Search } from '../../icons'
import { useIssues } from '../../checks'
import { useEditor } from '../../editorStore'
import { useEditorLayers } from '../../editorLayers'
import { resetLayers, setLayer } from '../../editorLayerActions'
import { cn } from '../../ui/cn'
import { type EditorCtx } from './ctx'
import { ChipButton } from './kit'
import CheckTab from './CheckTab'
import { Tree } from './lapisan/Tree'
import { GROUP_CATS, buildBuildingNodes, buildFloorNodes, buildSearchNodes, issueLevels, searchAll, type TNode } from './lapisan/model'
import { useCollapsed } from './lapisan/useCollapsed'

// Panel kiri: apa yang ada di lantai aktif. Pohon + cari + mata/gembok per grup + kaki Periksa.
// `action`: tombol kecil di kanan kepala (mis. tutup Lapisan di kolom sempit)
export default function Lapisan({ ctx, noCheck, action }: { ctx: EditorCtx; noCheck?: boolean; action?: ReactNode }) {
  const { data, building, level, bmode, selectedIds, select, setTool, goTo, setBuilding, query, setQuery, updateRoom, routeLinks, floorLinks } = ctx
  const issues = useIssues((s) => s.issues)
  const layers = useEditorLayers((s) => s.layers)
  const showDims = useEditor((s) => s.showDims)
  const toggleDims = useEditor((s) => s.toggleDims)
  const coverage = useMapStore((s) => s.showCoverage)
  const setCoverage = useMapStore((s) => s.setCoverage)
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
    const offFloor = (n.bid !== undefined && n.bid !== building.id) || (n.lv !== undefined && n.lv !== level)
    if ((e.shiftKey || e.ctrlKey || e.metaKey) && !offFloor) {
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
          <header className="flex h-10 shrink-0 items-center gap-1">
            {/* native: baris tombol kembali rapat 28 px; Button aplikasi lebih lebar dan bergeser */}
            <button type="button" onClick={() => setView('tree')} className="flex h-8 coarse:min-h-11 cursor-pointer items-center gap-2 rounded-pill px-3 text-fg text-caption font-emphasis hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-interactive">
              <ArrowLeft aria-hidden size={16} /> Lapisan
            </button>
          </header>
          <div className="-mx-2 flex min-h-0 flex-1 flex-col">{/* CheckTab punya talang dan gulir sendiri */}<CheckTab ctx={ctx} /></div>
        </>
      ) : (
        <>
          <header className="flex h-10 shrink-0 items-baseline gap-2 px-2 pt-3">
            <h2 className="m-0 shrink-0 text-fg font-emphasis text-body" title={bmode ? 'Gedung' : `Lapisan, ${building.name}, ${floorName}`}>{bmode ? 'Gedung' : 'Lapisan'}</h2>
            <span className="min-w-0 flex-1 truncate tabular-nums slashed-zero text-fg-subtle text-caption" title={bmode ? 'jumlah gedung' : `objek di ${floorName}`}>{bmode ? `${data.buildings.length} gedung` : `${objCount} objek`}</span>
            {action && <span className="shrink-0 self-center">{action}</span>}
          </header>
          {!bmode && (
            <label className="mx-2 mb-3 flex h-9 shrink-0 items-center gap-2 rounded-pill border border-transparent bg-surface-subtle pr-2 pl-3 coarse:h-11 transition-colors duration-fast ease-out motion-reduce:transition-none focus-within:border-interactive focus-within:bg-surface focus-within:shadow-focus">
              <Search aria-hidden className="w-4 h-4 shrink-0 text-fg-subtle" />
              <input
                ref={searchRef}
                type="search"
                aria-label="Cari ruangan, perangkat, IP di semua gedung"
                aria-keyshortcuts="/"
                placeholder="Cari ruang atau perangkat"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Escape' && query) { e.stopPropagation(); setQuery('') } }}
                className="min-w-0 flex-1 bg-transparent text-fg outline-none placeholder:text-fg-subtle text-caption"
              />
              {!query && <Kbd keys="/" />}
            </label>
          )}
          <div className="min-h-0 flex-1 overflow-y-auto pb-2">
            {q && !bmode && !nodes.length
              ? <p className="px-2 py-3 text-fg-muted text-caption">Tidak ada yang cocok di semua gedung.</p>
              : <Tree label={bmode ? 'Daftar gedung' : q ? 'Hasil cari' : `Objek ${floorName}`} nodes={nodes} selected={selected} onActivate={activate} onToggle={(n) => toggle(n.key)} onEye={bmode || q ? undefined : onEye} onLock={bmode || q ? undefined : onLock} />}
          </div>
          {/* Tampilkan di peta: sakelar tampilan cepat (hanya tampilanmu); daftar lengkap ada di grup Tampilan */}
          {!bmode && !q && (
            <div className="shrink-0 border-t border-line px-2 pt-3 pb-1">
              <div role="group" aria-label="Tampilkan di peta" className="flex flex-wrap gap-2">
                <ChipButton label="Label" pressed={layers.label.visible} onClick={() => setLayer('label', { visible: !layers.label.visible })} />
                <ChipButton label="Kabel" pressed={layers.link.visible} onClick={() => setLayer('link', { visible: !layers.link.visible })} />
                <ChipButton label="Pintu" pressed={layers.door.visible} onClick={() => setLayer('door', { visible: !layers.door.visible })} />
                <ChipButton label="Heatmap" pressed={coverage} onClick={() => setCoverage(!coverage)} />
                <ChipButton label="Ukuran" pressed={showDims} onClick={toggleDims} />
              </div>
            </div>
          )}
          {/* desktop: daftar masalah pindah ke chip di bilah atas */}
          {!noCheck && (
          <button
              type="button"
              onClick={() => setView('issues')}
              className={cn('flex h-10 coarse:h-11 shrink-0 cursor-pointer items-center gap-2 border-t border-line px-3 text-left text-caption hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive', issues.length ? (errs ? 'text-status-danger' : 'text-status-warn') : 'text-fg-muted')}
            >
              {issues.length ? <CircleAlert aria-hidden size={16} className="shrink-0" /> : <CheckCircle2 aria-hidden size={16} className="shrink-0 text-status-ok" />}
              <span className="min-w-0 flex-1 truncate">{issues.length ? <>Periksa denah, <span className="tabular-nums slashed-zero">{issues.length}</span> masalah</> : 'Denah bersih'}</span>
            </button>
          )}
        </>
      )}
    </section>
  )
}
