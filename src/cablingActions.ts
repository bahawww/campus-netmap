// Aksi kabel cepat: sambung otomatis ke switch terdekat (F10) dan ubah massal kabel terpilih (F27). Tiap aksi = satu undo.
import type { EditorAction } from './editorActions'
import { useDataStore } from './dataStore'
import { useEditor } from './editorStore'
import { undoManager } from './collab'
import { fillPorts, planUplinks, type Uplink } from './autoConnect'
import { toast } from './toast'
import type { LinkKind } from './types'
import { LINK_KIND_LABEL } from './labels'

const S = () => useDataStore.getState()

// Beberapa aksi store dalam satu tick digabung jadi satu langkah undo; stopCapturing di kedua sisi agar tidak menempel ke aksi lain
function oneUndo<T>(fn: () => T): T {
  undoManager.stopCapturing()
  try { return fn() } finally { undoManager.stopCapturing() }
}

export function commitUplinks(items: Uplink[], route: boolean) {
  return oneUndo(() => S().batch(() => {
    const wiredItems = items.filter((it) => it.kind !== 'wireless')
    const wirelessItems = items.filter((it) => it.kind === 'wireless')
    const wiredIds = wiredItems.length ? S().addLinks(wiredItems.map(({ a, b, kind, portA, portB }) => ({ a, b, kind, portA, portB }))) : []
    const wirelessIds = wirelessItems.length ? S().addLinks(wirelessItems.map(({ a, b, kind, portA, portB }) => ({ a, b, kind, portA, portB }))) : []
    const routed = route && wiredIds.length ? S().autoRouteLinks(wiredIds).routed : 0
    return { ids: [...wiredIds, ...wirelessIds], routed }
  }))
}

export function setLinksKind(ids: string[], kind: LinkKind) {
  const want = new Set(ids)
  const change = (S().data?.links ?? []).filter((l) => want.has(l.id) && l.kind !== kind)
  oneUndo(() => change.forEach((l) => S().updateLink(l.id, { kind })))
  return change.length
}

export function fillLinkPorts(ids: string[]) {
  const d = S().data
  const patches = d ? fillPorts(d, ids) : []
  oneUndo(() => patches.forEach(([id, p]) => S().updateLink(id, p)))
  return patches.length
}

export const selectedLinkIds = () => {
  const sel = new Set(useEditor.getState().selectedIds)
  return (S().data?.links ?? []).filter((l) => sel.has(l.id)).map((l) => l.id)
}
const selectedPlan = () => { const d = S().data; return d ? planUplinks(d, useEditor.getState().selectedIds) : null }

export function runAutoConnect(items: Uplink[], route = false) {
  const { ids, routed } = commitUplinks(items, route)
  const skip = items.length - ids.length
  toast.success(`${ids.length} kabel dibuat${route ? `, ${routed} dirutekan` : ''}${skip ? `; ${skip} dilewati` : ''}`)
}

const KINDS = (['utp', 'fiber', 'wireless'] as const).map((k): [LinkKind, string] => [k, LINK_KIND_LABEL[k]])

export const cablingActions: EditorAction[] = [
  {
    id: 'cable-autoconnect',
    label: 'Sambung ke switch terdekat',
    group: 'Jaringan',
    keywords: 'kabel sambung otomatis uplink switch router terdekat port',
    surfaces: ['menu', 'palette'],
    enabled: () => !!selectedPlan()?.items.length,
    run: () => { const p = selectedPlan(); if (p?.items.length) runAutoConnect(p.items) },
  },
  {
    id: 'cable-fill-ports',
    label: 'Isi port kosong kabel terpilih',
    group: 'Jaringan',
    keywords: 'kabel port nomor otomatis isi',
    surfaces: ['menu', 'palette'],
    enabled: () => { const d = S().data; return !!d && fillPorts(d, selectedLinkIds()).length > 0 },
    run: () => { const n = fillLinkPorts(selectedLinkIds()); if (n) toast.success(`Port diisi pada ${n} kabel`) },
  },
  ...KINDS.map(([k, t]): EditorAction => ({
    id: `cable-kind-${k}`,
    label: `Jadikan kabel terpilih ${t}`,
    group: 'Jaringan',
    surfaces: ['palette'],
    keywords: `kabel jenis ${k} ${t} massal`,
    enabled: () => { const ids = new Set(selectedLinkIds()); return (S().data?.links ?? []).some((l) => ids.has(l.id) && l.kind !== k) },
    run: () => { setLinksKind(selectedLinkIds(), k) },
  })),
  ...(['straight', 'orth'] as const).map((r): EditorAction => ({
    id: `cable-route-${r}`,
    label: r === 'straight' ? 'Luruskan kabel terpilih' : 'Siku otomatis kabel terpilih',
    group: 'Jaringan',
    surfaces: ['palette'],
    keywords: 'kabel rute lurus siku massal',
    enabled: () => selectedLinkIds().length > 0,
    run: () => S().routeLinks(selectedLinkIds(), r),
  })),
]
