import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Activity,
  Building2,
  DoorOpen,
  Download,
  FileText,
  Gauge,
  LayoutGrid,
  MousePointer2,
  Map as MapIcon,
  Monitor,
  MonitorPlay,
  Moon,
  Search,
  Server,
  Sun,
  TriangleAlert,
  Users,
  X,
} from '../icons'
import { isOpen, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { editorActions } from '../editorActions'
import { useEditor } from '../editorStore'
import { kbd } from '../ui'
import { floorName } from '../dataUtil'
import { effStatus, useLiveDevices, type St } from '../live'
import { devicePath, navigate } from '../router'
import { useTheme, type ThemeMode } from '../theme'
import { Badge } from './ui/Badge'
import { IconButton } from './ui/Button'
import { cx } from './ui/cx'
import { Dialog } from './ui/Dialog'
import { StatusBadge, type DeviceStatusTone } from './ui/StatusBadge'

interface PaletteItem {
  id: string
  group: string
  label: string
  meta?: string
  icon: ReactNode
  badge?: ReactNode
  hint?: string
  run: (secondary?: boolean) => void
}

const ST_TONE: Record<St, DeviceStatusTone> = { up: 'up', down: 'down', none: 'unknown' }
const THEME_LABEL: Record<ThemeMode, string> = { system: 'Sistem', light: 'Terang', dark: 'Gelap' }
const THEME_ICON: Record<ThemeMode, typeof Monitor> = { system: Monitor, light: Sun, dark: Moon }

const norm = (s: string) => s.toLowerCase().trim()
const matches = (q: string, fields: (string | undefined)[]) => {
  if (!q) return true
  const tokens = q.split(/\s+/).filter(Boolean)
  const hay = fields.filter(Boolean).join(' ').toLowerCase()
  return tokens.every((t) => hay.includes(t))
}

// Command Palette global (Ctrl+K / Cmd+K): cari lintas perangkat, gedung & ruangan, alarm aktif, halaman, dan aksi cepat.
export default function CommandPalette({ open, onClose, initialQuery }: { open: boolean; onClose: () => void; initialQuery?: () => string }) {
  return (
    <Dialog open={open} onClose={onClose} title="Pencarian cepat" size="md">
      {open && <CommandPaletteBody onClose={onClose} initialQuery={initialQuery} />}
    </Dialog>
  )
}

function CommandPaletteBody({ onClose, initialQuery }: { onClose: () => void; initialQuery?: () => string }) {
  const [query, setQuery] = useState(() => initialQuery?.() ?? '')
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const listId = useId()

  const data = useDataStore((s) => s.data)
  const live = useLiveDevices()
  const alarms = useAlarms((s) => s.active)
  const maint = useAlarms((s) => s.maint)
  const role = useMe((s) => s.role)
  const themeMode = useTheme((s) => s.mode)
  const cycleTheme = useTheme((s) => s.cycle)

  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.focus())
    return () => cancelAnimationFrame(id)
  }, [])

  const items = useMemo<PaletteItem[]>(() => {
    const q = norm(query)
    const out: PaletteItem[] = []
    const maintSet = new Set(maint)
    const bMap = new Map((data?.buildings ?? []).map((b) => [b.id, b]))

    // 1. Perangkat (Enter: peta, Shift+Enter: halaman detail)
    if (data) {
      const devLimit = q ? 8 : 4
      let devCount = 0
      for (const f of data.devices.features) {
        const p = f.properties
        const bName = bMap.get(p.building)?.name ?? p.building
        if (!matches(q, [p.name, p.ip, p.mac, p.model, p.room, p.type, bName])) continue
        const tone: DeviceStatusTone = maintSet.has(p.id) ? 'maintenance' : ST_TONE[effStatus(p, live)]
        out.push({
          id: `dev:${p.id}`,
          group: 'Perangkat',
          label: p.name,
          meta: [p.ip || 'tanpa IP', bName, p.room].filter(Boolean).join(' / '),
          icon: <Server aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />,
          badge: <StatusBadge status={tone} compact />,
          hint: 'Enter: Peta',
          run: (secondary) => {
            onClose()
            navigate(secondary ? devicePath(p.id) : `/digital-twin?node=${encodeURIComponent(p.id)}`)
          },
        })
        if (++devCount >= devLimit) break
      }

      // 2. Gedung & Ruangan
      const locLimit = q ? 8 : 3
      let locCount = 0
      for (const b of data.buildings) {
        if (locCount >= locLimit) break
        if (!matches(q, [b.name, b.id, 'gedung'])) continue
        out.push({
          id: `bld:${b.id}`,
          group: 'Gedung & Ruangan',
          label: b.name,
          meta: `${b.floors.length} lantai`,
          icon: <Building2 aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />,
          run: () => {
            onClose()
            navigate(`/digital-twin?b=${encodeURIComponent(b.id)}`)
          },
        })
        locCount++
      }
      for (const f of data.rooms.features) {
        if (locCount >= locLimit) break
        const r = f.properties
        if (!r.name && !r.code) continue
        if (!q && (r.kind === 'corridor' || r.kind === 'void')) continue
        const b = bMap.get(r.building)
        const bName = b?.name ?? r.building
        const fName = floorName(b, r.level)
        if (!matches(q, [r.name, r.code, r.use, bName, fName])) continue
        out.push({
          id: `room:${r.id}`,
          group: 'Gedung & Ruangan',
          label: r.code && r.name ? `${r.code} ${r.name}` : (r.name || r.code || 'Ruang'),
          meta: `${bName} / ${fName}`,
          icon: <DoorOpen aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />,
          run: () => {
            onClose()
            navigate(`/digital-twin?b=${encodeURIComponent(r.building)}&floor=${r.level}`)
          },
        })
        locCount++
      }
    }

    // 3. Alarm aktif
    const alarmLimit = q ? 6 : 3
    let alarmCount = 0
    for (const a of alarms) {
      if (alarmCount >= alarmLimit) break
      if (!matches(q, [a.name, a.kind, a.device, a.note ?? '', 'alarm', 'insiden'])) continue
      const openState = isOpen(a)
      out.push({
        id: `alarm:${a.id}`,
        group: 'Alarm aktif',
        label: a.name,
        meta: a.kind,
        icon: <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-(--color-error)" />,
        badge: openState
          ? <Badge tone="error" dot size="sm">Terbuka</Badge>
          : <Badge tone="warning" dot size="sm">{a.state === 'ack' ? 'Diakui' : 'Terdampak'}</Badge>,
        run: () => {
          onClose()
          navigate('/alarm')
        },
      })
      alarmCount++
    }

    // 4. Halaman
    const pages: { href: string; label: string; keywords: string; icon: typeof LayoutGrid; adminOnly?: boolean }[] = [
      { href: '/', label: 'Ringkasan', keywords: 'overview home beranda dashboard', icon: LayoutGrid },
      { href: '/digital-twin', label: 'Digital twin', keywords: 'peta map topologi denah gedung', icon: MapIcon },
      { href: '/alarm', label: 'Alarm', keywords: 'insiden gangguan alert maintenance', icon: TriangleAlert },
      { href: '/anomali', label: 'Anomali AI', keywords: 'ai deteksi skor', icon: Activity },
      { href: '/perangkat', label: 'Perangkat', keywords: 'inventaris device router switch ap server', icon: Server },
      { href: '/pemantauan', label: 'Pemantauan', keywords: 'monitoring rtt ping librenms telemetri', icon: Gauge },
      { href: '/laporan', label: 'Laporan', keywords: 'sla uptime ekspor csv pdf excel qr', icon: FileText },
      { href: '/dinding', label: 'Layar dinding', keywords: 'kiosk tv noc dinding', icon: MonitorPlay },
      { href: '/akses', label: 'Akses', keywords: 'admin pengguna audit peran', icon: Users, adminOnly: true },
    ]
    for (const p of pages) {
      if (p.adminOnly && role !== 'admin') continue
      if (!matches(q, [p.label, p.href, p.keywords])) continue
      const Icon = p.icon
      out.push({
        id: `page:${p.href}`,
        group: 'Halaman',
        label: p.label,
        meta: p.href,
        icon: <Icon aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />,
        run: () => {
          onClose()
          navigate(p.href)
        },
      })
    }

    // 5. Aksi cepat
    const ThemeIcon = THEME_ICON[themeMode]
    const actions: { id: string; label: string; meta: string; keywords: string; icon: ReactNode; run: () => void }[] = [
      {
        id: 'act:theme',
        label: 'Ganti tema',
        meta: `Saat ini: ${THEME_LABEL[themeMode]}`,
        keywords: 'tema gelap terang sistem dark light theme',
        icon: <ThemeIcon aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />,
        run: () => {
          cycleTheme()
          onClose()
        },
      },
      {
        id: 'act:export',
        label: 'Buka Laporan & ekspor',
        meta: 'CSV, Excel, PDF denah, Label QR',
        keywords: 'ekspor export laporan pdf excel xlsx csv qr label cetak',
        icon: <Download aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />,
        run: () => {
          onClose()
          navigate('/laporan#ekspor')
          requestAnimationFrame(() => document.getElementById('ekspor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
        },
      },
    ]
    for (const act of actions) {
      if (!matches(q, [act.label, act.meta, act.keywords])) continue
      out.push({
        id: act.id,
        group: 'Aksi cepat',
        label: act.label,
        meta: act.meta,
        icon: act.icon,
        run: act.run,
      })
    }

    // 6. Aksi editor (hanya saat mode edit; sama dengan menu klik-kanan, plus yang tidak bertanda menu)
    if (useEditor.getState().editing) {
      let n = 0
      for (const a of editorActions()) {
        if (!q && n >= 6) break
        if (!a.enabled() || !matches(q, [a.label, a.keywords, a.group])) continue
        n++
        out.push({
          id: `editor:${a.id}`,
          group: 'Editor',
          label: a.label,
          meta: a.group,
          icon: <MousePointer2 aria-hidden="true" className="size-4 shrink-0 text-(--color-muted)" />,
          badge: a.shortcut ? <kbd className={kbd}>{a.shortcut}</kbd> : undefined,
          run: () => {
            onClose()
            a.run()
          },
        })
      }
    }

    return out
  }, [alarms, cycleTheme, data, live, maint, onClose, query, role, themeMode])

  const safeIdx = items.length ? Math.min(activeIdx, items.length - 1) : 0
  const activeItem = items[safeIdx]

  useEffect(() => {
    if (!activeItem) return
    const el = listRef.current?.querySelector<HTMLElement>(`[data-cmd-id="${CSS.escape(activeItem.id)}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [activeItem])

  const grouped = useMemo(() => {
    const groups: { name: string; entries: { item: PaletteItem; index: number }[] }[] = []
    const byName = new Map<string, { item: PaletteItem; index: number }[]>()
    items.forEach((item, index) => {
      let arr = byName.get(item.group)
      if (!arr) {
        arr = []
        byName.set(item.group, arr)
        groups.push({ name: item.group, entries: arr })
      }
      arr.push({ item, index })
    })
    return groups
  }, [items])

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!items.length) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((safeIdx + 1) % items.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((safeIdx - 1 + items.length) % items.length)
    } else if (e.key === 'Enter' && activeItem) {
      e.preventDefault()
      activeItem.run(e.shiftKey)
    }
  }

  return (
    <div className="flex flex-col gap-3">
        <div className="relative flex items-center">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 size-4 text-(--color-subtle)" />
          <input
            ref={inputRef}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={activeItem ? `${listId}-${safeIdx}` : undefined}
            aria-autocomplete="list"
            aria-label="Cari perangkat, gedung, ruangan, alarm, halaman, atau aksi"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActiveIdx(0) }}
            onKeyDown={onKeyDown}
            placeholder="Cari perangkat, IP, gedung, ruang, alarm, halaman..."
            className="h-10 w-full rounded-ctl border border-(--color-border-strong) bg-(--color-bg) pr-9 pl-9 text-body text-(--color-fg) placeholder:text-(--color-subtle) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11"
          />
          {query && (
            <IconButton
              label="Hapus pencarian"
              variant="ghost"
              size="sm"
              className="absolute right-1.5"
              icon={<X aria-hidden="true" className="size-4 shrink-0" />}
              onClick={() => { setQuery(''); setActiveIdx(0); inputRef.current?.focus() }}
            />
          )}
        </div>

        <div ref={listRef} id={listId} role="listbox" aria-label="Hasil pencarian" className="max-h-80 overflow-y-auto border-y border-(--color-border) py-1">
          {!grouped.length ? (
            <p className="px-3 py-8 text-center text-body text-(--color-muted)">Tidak ada hasil untuk &ldquo;{query}&rdquo;.</p>
          ) : (
            grouped.map((g, gi) => (
              <div key={g.name} className={cx(gi > 0 && 'mt-2 border-t border-(--color-border) pt-2')}>
                <div className="px-3 py-1 text-caption text-(--color-subtle)">{g.name}</div>
                <div className="flex flex-col gap-1">
                  {g.entries.map(({ item, index }) => {
                    const active = index === safeIdx
                    return (
                      <button
                        key={item.id}
                        id={`${listId}-${index}`}
                        data-cmd-id={item.id}
                        type="button"
                        role="option"
                        tabIndex={-1}
                        aria-selected={active}
                        onMouseEnter={() => setActiveIdx(index)}
                        onClick={(e) => item.run(e.shiftKey)}
                        className={cx(
                          'flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-ctl px-3 py-2 text-left transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11',
                          active ? 'bg-(--color-surface-accent) text-(--color-fg)' : 'text-(--color-fg) hover:bg-(--color-surface)',
                        )}
                      >
                        {item.icon}
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-body font-title text-(--color-fg)">{item.label}</span>
                          {item.meta && <span className="truncate text-caption text-(--color-muted)">{item.meta}</span>}
                        </span>
                        {item.badge}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-micro text-(--color-subtle)">
          <span className="flex flex-wrap items-center gap-3">
            <span><kbd className="rounded-chip border border-(--color-border) bg-(--color-surface) px-1 py-0.5 font-mono text-(--color-fg)">↑↓</kbd> pilih</span>
            <span><kbd className="rounded-chip border border-(--color-border) bg-(--color-surface) px-1 py-0.5 font-mono text-(--color-fg)">Enter</kbd> buka</span>
            <span><kbd className="rounded-chip border border-(--color-border) bg-(--color-surface) px-1 py-0.5 font-mono text-(--color-fg)">Shift+Enter</kbd> detail perangkat</span>
          </span>
          <span><kbd className="rounded-chip border border-(--color-border) bg-(--color-surface) px-1 py-0.5 font-mono text-(--color-fg)">Esc</kbd> tutup</span>
        </div>
      </div>
  )
}
