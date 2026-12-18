import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  CommandPalette as UiCommandPalette, CommandPaletteFooter, CommandPaletteInput, EmptyState, Kbd, StatusDot, useCommandPaletteContext,
  type CommandPaletteItem as SearchableItem, type CommandPaletteSource as SearchSource,
} from '../ui'
import { cn } from '../ui/cn'
import {
  Building2,
  DoorOpen,
  Download,
  FileText,
  Gauge,
  LayoutGrid,
  MousePointer2,
  Map as MapIcon,
  Monitor,
  Moon,
  Server,
  Sun,
  TriangleAlert,
  Users,
  type Icon,
} from '../icons'
import { isOpen, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { getEditorPaletteActions, useEditRail } from '../shell/editRail'
import { floorName } from '../dataUtil'
import { alarmKindLabel, deviceTypeLabel, PAGES, STATUS_LABEL } from '../labels'
import { effStatus, useLiveDevices, type St } from '../live'
import { devicePath, navigate } from '../router'
import { useTheme, type ThemeMode } from '../theme'
import { EmptyFigure } from './EmptyFigure'
import DeviceIcon from './DeviceIcon'
import { scrollInPane } from '../scrollInPane'
import { useCoarsePointer } from '../splitNav'

type Tone = 'success' | 'warning' | 'error' | 'accent' | 'neutral'

// Data satu baris. `run` ikut di auxiliaryData supaya Enter dan klik lewat jalur yang sama.
interface Aux {
  group: string
  meta?: ReactNode
  icon: ReactNode
  status?: { tone: Tone; text: string }
  shortcut?: string
  run: (secondary?: boolean) => void
}
interface PaletteItem extends SearchableItem<Aux> {}

const ST_TONE: Record<St, { tone: Tone; text: string }> = {
  up: { tone: 'success', text: STATUS_LABEL.up },
  down: { tone: 'error', text: STATUS_LABEL.down },
  none: { tone: 'neutral', text: STATUS_LABEL.unknown },
}
const MAINT_STATUS = { tone: 'neutral' as Tone, text: STATUS_LABEL.maintenance }
const THEME_LABEL: Record<ThemeMode, string> = { system: 'Sistem', light: 'Terang', dark: 'Gelap' }
const THEME_ICON: Record<ThemeMode, typeof Monitor> = { system: Monitor, light: Sun, dark: Moon }

const norm = (s: string) => s.toLowerCase().trim()
const matches = (q: string, fields: (string | undefined)[]) => {
  if (!q) return true
  const tokens = q.split(/\s+/).filter(Boolean)
  const hay = fields.filter(Boolean).join(' ').toLowerCase()
  return tokens.every((t) => hay.includes(t))
}

const icon = (I: Icon, err = false) => <I aria-hidden="true" className={cn('size-4 shrink-0', err ? 'text-error-fill' : 'text-muted')} />

// Pesan kosong satu kalimat dengan figur Query; palet tidak punya slot aksi di sini.
const EMPTY_TEXT = (
  <EmptyState isCompact icon={<EmptyFigure name="Query" label="Query: pencarian tanpa hasil" surface="var(--color-background-surface)" />} title="Tidak ada hasil" description="Coba nama perangkat, IP, gedung, atau ruang." />
)

// Command Palette global (Ctrl+K / Cmd+K): cari lintas perangkat, gedung & ruangan, alarm aktif, halaman, dan aksi cepat.
export default function CommandPalette({ open, onClose, initialQuery }: { open: boolean; onClose: () => void; initialQuery?: () => string }) {
  // Dipasang ulang tiap buka: query awal dibaca sekali, dan fokus kembali ke pemicu saat ditutup.
  if (!open) return null
  return <PaletteBody onClose={onClose} initialQuery={initialQuery} />
}

function PaletteBody({ onClose, initialQuery }: { onClose: () => void; initialQuery?: () => string }) {
  const coarse = useCoarsePointer()
  const [seed] = useState(() => initialQuery?.() ?? '')
  const [text, setText] = useState(seed)
  const seedRef = useRef(seed)
  const shiftRef = useRef(false)
  const lastRef = useRef<PaletteItem[]>([])
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose }, [onClose])
  // Chunk palet bisa selesai dimuat (dan state awal dibaca) sebelum ketikan di kolom sementara selesai: baca ulang saat commit
  const lateSeed = useRef(initialQuery)
  useLayoutEffect(() => {
    const q = lateSeed.current?.() ?? ''
    if (q && q !== seedRef.current) { seedRef.current = q; setText(q) }
  }, [])

  const data = useDataStore((s) => s.data)
  const live = useLiveDevices()
  const alarms = useAlarms((s) => s.active)
  const maint = useAlarms((s) => s.maint)
  const role = useMe((s) => s.role)
  const themeMode = useTheme((s) => s.mode)
  const cycleTheme = useTheme((s) => s.cycle)
  const editing = useEditRail((s) => s.on || s.phone)

  const source = useMemo<SearchSource<PaletteItem>>(() => {
    const build = (query: string): PaletteItem[] => {
      const q = norm(query)
      const out: PaletteItem[] = []
      const close = () => closeRef.current()
      const add = ({ id, label, ...aux }: { id: string; label: string } & Aux) => out.push({ id, label, auxiliaryData: aux })
      const maintSet = new Set(maint)
      const bMap = new Map((data?.buildings ?? []).map((b) => [b.id, b]))

      // 1. Perangkat (Enter: peta, Shift+Enter: halaman detail)
      if (data) {
        const devLimit = q ? 8 : 4
        // Peringkat: nama persis, lalu awalan nama, lalu sisanya (cocok lewat IP/gedung). "AP 1" mendahulukan AP 1, AP 10…, bukan AP 2 lewat 10.0.1.x
        const rank = (name: string) => { const n = norm(name); return !q ? 0 : n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3 }
        const devs = data.devices.features
          .map((f) => f.properties)
          .filter((p) => matches(q, [p.name, p.ip, p.mac, p.model, p.room, p.type, bMap.get(p.building)?.name ?? p.building]))
          .map((p, i) => ({ p, i, k: rank(p.name) }))
          .sort((a, b) => a.k - b.k || a.p.name.localeCompare(b.p.name, 'id', { numeric: true }))
          .slice(0, devLimit)
        for (const { p } of devs) {
          const bName = bMap.get(p.building)?.name ?? p.building
          add({
            id: `dev:${p.id}`,
            label: p.name,
            group: 'Perangkat',
            // Subjudul: jenis dan lokasi (H27). IP tetap bisa dicari, tidak ditulis di subjudul
            meta: [deviceTypeLabel(p.type), [bName, p.room].filter(Boolean).join(' / ')].filter(Boolean).join(' · '),
            icon: <DeviceIcon type={p.type} label={false} />,
            status: maintSet.has(p.id) ? MAINT_STATUS : ST_TONE[effStatus(p, live)],
            run: (secondary) => {
              close()
              navigate(secondary ? devicePath(p.id) : `/digital-twin?node=${encodeURIComponent(p.id)}`)
            },
          })
        }

        // 2. Gedung & Ruangan
        const locLimit = q ? 8 : 3
        let locCount = 0
        for (const b of data.buildings) {
          if (locCount >= locLimit) break
          if (!matches(q, [b.name, b.id, 'gedung'])) continue
          add({
            id: `bld:${b.id}`,
            label: b.name,
            group: 'Gedung & Ruangan',
            meta: `${b.floors.length} lantai`,
            icon: icon(Building2),
            run: () => {
              close()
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
          add({
            id: `room:${r.id}`,
            label: r.code && r.name ? `${r.code} ${r.name}` : (r.name || r.code || 'Ruang'),
            group: 'Gedung & Ruangan',
            meta: `${bName} / ${fName}`,
            icon: icon(DoorOpen),
            run: () => {
              close()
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
        if (!matches(q, [a.name, a.kind, alarmKindLabel(a.kind), a.device, a.note ?? '', 'alarm', 'insiden'])) continue
        const openState = isOpen(a)
        add({
          id: `alarm:${a.id}`,
          label: a.name,
          group: 'Alarm aktif',
          meta: alarmKindLabel(a.kind),
          icon: icon(TriangleAlert, true),
          status: openState ? { tone: 'error', text: 'Terbuka' } : { tone: 'warning', text: a.state === 'ack' ? 'Diakui' : 'Terdampak' },
          run: () => {
            close()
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
        { href: '/perangkat', label: 'Perangkat', keywords: 'inventaris device router switch ap server', icon: Server },
        { href: '/pemantauan', label: 'Pemantauan', keywords: 'monitoring rtt ping librenms telemetri', icon: Gauge },
        { href: '/laporan', label: 'Laporan', keywords: 'sla uptime ekspor csv pdf excel qr', icon: FileText },
        { href: '/akses', label: 'Akses', keywords: 'admin pengguna audit peran', icon: Users, adminOnly: true },
      ]
      for (const p of pages) {
        if (p.adminOnly && role !== 'admin') continue
        if (!matches(q, [p.label, p.href, p.keywords])) continue
        const Icon = p.icon
        add({
          id: `page:${p.href}`,
          label: p.label,
          group: 'Halaman',
          meta: PAGES.find((x) => x.href === p.href)?.description,
          icon: icon(Icon),
          run: () => {
            close()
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
          icon: icon(ThemeIcon),
          run: () => {
            cycleTheme()
            close()
          },
        },
        {
          id: 'act:export',
          label: 'Buka Laporan & ekspor',
          meta: 'CSV, Excel, PDF denah, Label QR',
          keywords: 'ekspor export laporan pdf excel xlsx csv qr label cetak',
          icon: icon(Download),
          run: () => {
            close()
            navigate('/laporan#ekspor')
            requestAnimationFrame(() => scrollInPane(document.getElementById('ekspor'), 'start'))
          },
        },
      ]
      for (const act of actions) {
        if (!matches(q, [act.label, act.meta, act.keywords])) continue
        add({ id: act.id, label: act.label, group: 'Aksi cepat', meta: act.meta, icon: act.icon, run: act.run })
      }

      // 6. Aksi editor (hanya saat mode edit; sama dengan menu klik-kanan, plus yang tidak bertanda menu)
      void editing
      let n = 0
      for (const a of getEditorPaletteActions()) {
        if (!q && n >= 6) break
        if (!matches(q, [a.label, a.keywords, a.group])) continue
        n++
        add({
          id: `editor:${a.id}`,
          label: a.label,
          group: 'Editor',
          meta: a.group,
          icon: icon(a.icon ?? MousePointer2),
          shortcut: a.shortcut,
          run: () => {
            close()
            a.run()
          },
        })
      }

      lastRef.current = out
      return out
    }
    return {
      // Query awal dipakai selama pengguna belum mengetik; begitu diubah, seedRef dikosongkan.
      bootstrap: () => build(seedRef.current),
      search: (query) => build(query),
    }
  }, [alarms, cycleTheme, data, editing, live, maint, role, themeMode])

  // Enter (dan klik) lewat onValueChange; Shift+Enter dicatat di input supaya bisa membuka halaman detail.
  const onValueChange = (value: string) => {
    const item = lastRef.current.find((i) => i.id === value)
    const secondary = shiftRef.current
    shiftRef.current = false
    item?.auxiliaryData?.run(secondary)
    // Sesudah pindah halaman fokus tidak boleh tertinggal di <body>: pindah ke judul halaman baru (atau main), seperti Esc ke pemicu
    window.setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      const el = document.querySelector<HTMLElement>('[data-vt-page] h1, [role=main] h1, [role=main]')
      if (!el) return
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
      el.focus({ preventScroll: true })
    }, 120)
  }

  return (
    <UiCommandPalette
      isOpen
      onOpenChange={(next) => { if (!next) closeRef.current() }}
      searchSource={source}
      label="Pencarian cepat"
      width={640}
      maxHeight={480}
      input={
        <PaletteInput
          value={text}
          onText={(v) => { seedRef.current = ''; setText(v) }}
          onShift={(s) => { shiftRef.current = s }}
          placeholder="Cari halaman, perangkat, atau alarm"
        />
      }
      // Jari: petunjuk papan ketik tidak berguna; fragmen kosong (undefined memunculkan footer bawaan)
      footer={coarse ? <></> : (
        <CommandPaletteFooter>
          <span className="flex flex-wrap items-center gap-3 text-micro text-subtle coarse:hidden">
            <span><Kbd keys="↑↓" /> pilih</span>
            <span><Kbd keys="Enter" /> buka</span>
            <span><Kbd keys="Shift+Enter" /> detail perangkat</span>
            <span><Kbd keys="Esc" /> tutup</span>
          </span>
        </CommandPaletteFooter>
      )}
      renderItem={(item, isSelected) => <PaletteRow item={item} isSelected={isSelected} />}
      emptySearchText={EMPTY_TEXT}
      emptyBootstrapText={EMPTY_TEXT}
      onValueChange={onValueChange}
    />
  )
}

// Input palet: teks dikendalikan di sini supaya query awal bisa tampil, lalu diteruskan ke pencarian palet.
function PaletteInput({ value, onText, onShift, placeholder }: { value: string; onText: (v: string) => void; onShift: (s: boolean) => void; placeholder: string }) {
  const ctx = useCommandPaletteContext()
  const valueRef = useRef(value)
  valueRef.current = value
  const textRef = useRef(onText)
  textRef.current = onText
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx
  const synced = useRef(value)
  // Ketikan pertama tidak boleh hilang selama animasi buka: huruf yang jatuh di luar isian (sebelum palet memindahkan fokus)
  // ditambahkan ke query lalu fokus dipindah ke isian. Fokus tidak direbut lebih awal: palet mencatat pemicu untuk Esc.
  useLayoutEffect(() => {
    const field = () => document.querySelector<HTMLInputElement>('[data-command-palette] input')
    const onKey = (e: KeyboardEvent) => {
      const el = field()
      if (!el || document.activeElement === el || e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      const v = valueRef.current + e.key
      textRef.current(v)
      synced.current = v
      ctxRef.current?.setSearch(v)
      el.focus()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [])
  // Query awal yang terlambat (dibaca ulang saat commit) diteruskan ke pencarian palet
  useEffect(() => {
    if (synced.current === value) return
    synced.current = value
    ctx?.setSearch(value)
  }, [ctx, value])
  // Hasil teratas aktif sejak buka dan tiap query baru (palet mengosongkan sorotan per query), jadi Enter langsung membuka hasil teratas
  const results = ctx?.searchResults
  const busy = ctx?.isBusy
  const count = ctx?.selectableItems.length ?? 0
  useEffect(() => {
    const c = ctxRef.current
    if (c && !busy && count > 0 && c.highlightedIndex < 0) c.setHighlightedIndex(0)
  }, [results, busy, count])
  return (
    <CommandPaletteInput
      label="Cari perangkat, gedung, ruangan, alarm, halaman, atau aksi"
      placeholder={placeholder}
      value={value}
      onValueChange={(v) => { onText(v); synced.current = v; ctx?.setSearch(v) }}
      onKeyDown={(e) => { if (e.key === 'Enter') onShift(e.shiftKey) }}
    />
  )
}

// Bagian label yang cocok dengan kueri digarisbawahi aksen (mockup palet). Kueri multi-kata: token pertama yang ditemukan.
function Highlight({ text, query }: { text: string; query: string }) {
  const q = norm(query)
  const tok = q ? q.split(/\s+/).find((t) => text.toLowerCase().includes(t)) : undefined
  if (!tok) return <>{text}</>
  const at = text.toLowerCase().indexOf(tok)
  return <>{text.slice(0, at)}<span className="underline decoration-accent decoration-2 underline-offset-4">{text.slice(at, at + tok.length)}</span>{text.slice(at + tok.length)}</>
}

// Status di kanan baris: kapsul tint merah untuk mati/terbuka, kapsul netral untuk lainnya
const STATUS_PILL: Record<Tone, string> = {
  error: 'bg-surface-error text-error',
  warning: 'bg-background-muted text-warning',
  success: 'bg-background-muted text-muted',
  accent: 'bg-background-muted text-muted',
  neutral: 'bg-background-muted text-muted',
}

function PaletteRow({ item, isSelected }: { item: PaletteItem; isSelected: boolean }) {
  const a = item.auxiliaryData
  const query = useCommandPaletteContext()?.search ?? ''
  const bad = a?.status?.tone === 'error'
  return (
    // Item palet sudah memberi padding 8px/12px; baris ini tanpa padding sendiri supaya tinggi total sekitar 44 sampai 52px (H27)
    <div className={cn('flex min-h-9 w-full items-center gap-3', isSelected && 'text-fg')}>
      {/* Ubin ikon 32: netral, merah tint untuk perangkat mati dan alarm terbuka */}
      {a?.icon && <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-inset', bad ? 'bg-surface-error text-error' : 'bg-background-muted')}>{a.icon}</span>}
      <span className="flex min-w-0 flex-1 flex-col">
        <span title={item.label} className="text-body font-title text-fg wrap-anywhere">
          {/* Nama aksesibel utuh; versi bergaris bawah hanya visual supaya teks tidak terpecah bagi pembaca layar */}
          <span className="sr-only">{item.label}</span>
          <span aria-hidden="true"><Highlight text={item.label} query={query} /></span>
        </span>
        {a?.meta && <span title={typeof a.meta === 'string' ? a.meta : undefined} className="text-caption text-muted tabular-nums slashed-zero wrap-anywhere">{a.meta}</span>}
      </span>
      {a?.shortcut && <Kbd keys={a.shortcut} />}
      {a?.status && (
        <span className={cn('inline-flex h-6 shrink-0 items-center gap-1 rounded-pill px-2 text-hint font-title', STATUS_PILL[a.status.tone])}>
          <StatusDot variant={a.status.tone === 'accent' ? 'info' : a.status.tone} label={a.status.text} />
          <span aria-hidden="true">{a.status.text}</span>
        </span>
      )}
    </div>
  )
}
