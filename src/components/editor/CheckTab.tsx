import { useId, useState } from 'react'
import { useIssues, type Issue } from '../../checks'
import { fixKind, ipFixes } from '../../checkFixes'
import { useDataStore } from '../../dataStore'
import { useRenameFocus } from '../../inspActions'
import { useMapStore } from '../../store'
import { Button, IconButton } from '../../ui'
import { cn } from '../../ui/cn'
import { Cable, CheckCircle2, ChevronRight, CircleAlert, Footprints, Frame, Server, Square, TriangleAlert, X, type Icon } from '../../icons'
import { type EditorCtx } from './ctx'
import { ChipButton } from './kit'

// Jenis masalah dari awalan kunci Issue (checks.ts, rack.ts): judul grup dan ikonnya
const KIND: Record<string, { title: string; icon: Icon }> = {
  utp: { title: 'Kabel UTP terlalu panjang', icon: Cable },
  st: { title: 'Tangga hanya di satu lantai', icon: Footprints },
  sk: { title: 'Tangga melompati lantai', icon: Footprints },
  nm: { title: 'Ruang tanpa nama', icon: Square },
  ov: { title: 'Ruang tumpang tindih', icon: Square },
  rf: { title: 'Ruang di luar bentuk lantai', icon: Square },
  fo: { title: 'Bentuk lantai keluar dari denah gedung', icon: Frame },
  df: { title: 'Perangkat di luar bentuk lantai', icon: Server },
  out: { title: 'Perangkat di luar ruang', icon: Server },
  noip: { title: 'Perangkat tanpa IP', icon: Server },
  badip: { title: 'IP tidak valid', icon: Server },
  dup: { title: 'IP dipakai ganda', icon: Server },
  mac: { title: 'MAC tidak valid', icon: Server },
  port: { title: 'Port melebihi kapasitas', icon: Server },
  noport: { title: 'Data port belum diisi', icon: Server },
  poe: { title: 'Anggaran PoE', icon: Server },
  rack: { title: 'Susunan rak', icon: Server },
}
const OTHER = { title: 'Masalah lain', icon: CircleAlert }
const kindOf = (key: string) => key.split('-')[0]

// "A", "A dan B", "A, B, dan 3 lagi"
const joinList = (xs: string[]) => (xs.length <= 2 ? xs.join(' dan ') : `${xs.slice(0, 2).join(', ')}, dan ${xs.length - 2} lagi`)

interface Group { kind: string; title: string; icon: Icon; list: Issue[]; err: boolean }

// Satu grup per jenis; grup berisi galat dulu, lalu yang terbanyak
function groupsOf(issues: readonly Issue[]): Group[] {
  const m = new Map<string, Issue[]>()
  for (const x of issues) { const k = kindOf(x.key); m.set(k, [...(m.get(k) ?? []), x]) }
  return [...m]
    .map(([kind, list]) => ({ kind, ...(KIND[kind] ?? OTHER), list, err: list.some((x) => x.sev === 'err') }))
    .sort((a, b) => (a.err === b.err ? b.list.length - a.list.length : a.err ? -1 : 1))
}

const ROW = 'flex cursor-pointer text-left rounded-control transition-colors duration-fast ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive'

// Periksa denah: masalah dikelompokkan per jenis (judul, lokasi, jumlah) dengan filter semua lantai / lantai ini.
// Grup dibuka untuk melihat tiap masalah; klik masalah = pindah ke objeknya. `onClose` = tombol tutup di kepala (popover desktop).
export default function CheckTab({ ctx, onClose }: { ctx: EditorCtx; onClose?: () => void }) {
  const { data, goTo } = ctx
  const uid = useId()
  const issues = useIssues((s) => s.issues)
  const bid = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const [scope, setScope] = useState<'all' | 'here'>('all')
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const here = issues.filter((x) => x.bid === bid && x.level === level)
  const groups = groupsOf(scope === 'here' ? here : issues)
  const one = groups.length === 1 // satu jenis saja: langsung terbuka

  // Lokasi: di gedung aktif cukup nama lantai, selain itu "Gedung, Lantai"
  const place = (x: Pick<Issue, 'bid' | 'level'>, short?: boolean) => {
    const b = data.buildings.find((y) => y.id === x.bid)
    const fl = b?.floors.find((f) => f.level === x.level)?.name ?? `Lantai ${x.level + 1}`
    return short && x.bid === bid ? fl : `${b?.name ?? x.bid}, ${fl}`
  }
  const where = (list: Issue[]) => joinList([...new Set(list.map((x) => place(x, true)))])
  // IP: langsung diganti IP bebas (satu undo); nama: buka objeknya lalu fokus ke isian nama
  const fix = (x: Issue) => {
    if (fixKind(x.key) === 'ip') return useDataStore.getState().updateDevices(ipFixes(data, x))
    goTo(x.bid, x.level, x.ids)
    useRenameFocus.getState().request()
  }
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })

  return (
    <section aria-labelledby={`${uid}-h`} className="flex min-h-0 flex-1 flex-col text-fg">
      <header className="flex shrink-0 items-center gap-2 pt-3 pr-3 pb-2 pl-4">
        <h2 id={`${uid}-h`} className="m-0 min-w-0 flex-1 text-body font-emphasis">Periksa denah</h2>
        {onClose && <IconButton label="Tutup" variant="ghost" size="sm" icon={<X aria-hidden="true" size={16} className="shrink-0" />} onClick={onClose} />}
      </header>
      {!issues.length ? (
        <p className="flex items-center gap-2 px-4 pt-1 pb-4 text-caption text-fg-muted">
          <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0 text-status-ok" />
          <span>Tidak ada masalah ditemukan.</span>
        </p>
      ) : (
        <>
          <div role="group" aria-label="Cakupan" className="flex shrink-0 flex-wrap gap-2 px-4 pb-3">
            <ChipButton label={`Semua lantai, ${issues.length}`} pressed={scope === 'all'} onClick={() => setScope('all')} />
            <ChipButton label={`Lantai ini, ${here.length}`} pressed={scope === 'here'} onClick={() => setScope('here')} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-line p-1">
            {!groups.length && <p className="px-3 py-3 text-caption text-fg-muted">Lantai ini bersih. Masalah lain ada di lantai lain.</p>}
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {groups.map((g) => {
                const isOpen = one || open.has(g.kind)
                const id = `${uid}-${g.kind}`
                return (
                  <li key={g.kind}>
                    <button type="button" aria-expanded={isOpen} aria-controls={id} onClick={() => toggle(g.kind)} className={cn(ROW, 'w-full items-center gap-3 px-3 py-2 coarse:min-h-11', isOpen && 'bg-surface-subtle')}>
                      <g.icon aria-hidden="true" className="w-4 h-4 shrink-0 text-fg-muted" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-caption font-emphasis">{g.title}</span>
                        <span className="block truncate text-caption text-fg-muted">{where(g.list)}</span>
                      </span>
                      <span className={cn('inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-pill px-1 text-caption font-emphasis tabular-nums slashed-zero', g.err ? 'bg-status-danger-surface text-status-danger' : 'bg-status-warn-surface text-status-warn')}>
                        {g.list.length}<span className="sr-only"> {g.err ? 'perlu diperbaiki' : 'saran'}</span>
                      </span>
                      <ChevronRight aria-hidden="true" className={cn('w-4 h-4 shrink-0 text-fg-subtle transition-transform duration-fast motion-reduce:transition-none', isOpen && 'rotate-90')} />
                    </button>
                    {isOpen && (
                      <ul id={id} className="m-0 mb-1 flex list-none flex-col p-0 pl-7">
                        {g.list.map((x) => {
                          const fk = fixKind(x.key)
                          return (
                            <li key={x.key} className="flex items-center gap-1">
                              <button type="button" className={cn(ROW, 'min-w-0 flex-1 items-start gap-2 p-2')} onClick={() => goTo(x.bid, x.level, x.ids)}>
                                {x.sev === 'err'
                                  ? <CircleAlert className="w-4 h-4 shrink-0 translate-y-0.5 text-status-danger" aria-label="Perlu diperbaiki" />
                                  : <TriangleAlert className="w-4 h-4 shrink-0 translate-y-0.5 text-status-warn" aria-label="Saran" />}
                                <span className="min-w-0">
                                  <span className="block text-caption text-fg tabular-nums slashed-zero">{x.text}</span>
                                  <span className="block text-caption text-fg-muted">{place(x)}</span>
                                </span>
                              </button>
                              {fk && (
                                <>
                                  <span id={`${uid}-fix-${x.key}`} hidden>Perbaiki: {x.text}</span>
                                  <Button label="Perbaiki" aria-labelledby={`${uid}-fix-${x.key}`} variant="secondary" size="sm" className="mr-1 shrink-0" tooltip={fk === 'ip' ? 'Ganti dengan IP bebas di subnet lantainya' : 'Buka ruang dan isi namanya'} onClick={() => fix(x)} />
                                </>
                              )}
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>
          <p className="shrink-0 border-t border-line px-4 py-3 text-caption text-fg-muted">Klik masalah untuk memperbesar ke objeknya. Masalah tidak menghalangi Selesai edit.</p>
        </>
      )}
    </section>
  )
}
