import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CommandPalette as AstryxCommandPalette, CommandPaletteFooter, CommandPaletteInput, useCommandPaletteContext } from '@astryxdesign/core/CommandPalette'
import type { SearchSource, SearchableItem } from '@astryxdesign/core/Typeahead'
import * as stylex from '@stylexjs/stylex'
import { Kbd } from '@astryxdesign/core/Kbd'
import { StatusDot } from '@astryxdesign/core/StatusDot'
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
  ScrollText,
  type Icon,
} from '../icons'
import { isOpen, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { editorActions } from '../editorActions'
import { actionKbd } from '../editorKeys'
import { useEditor } from '../editorStore'
import { floorName } from '../dataUtil'
import { alarmKindLabel, deviceTypeLabel, PAGES, STATUS_LABEL } from '../labels'
import { effStatus, useLiveDevices, type St } from '../live'
import { devicePath, navigate } from '../router'
import { useTheme, type ThemeMode } from '../theme'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { EmptyFigure } from './EmptyFigure'
import DeviceIcon from './DeviceIcon'
import { c } from '../styles/app.stylex'
import { scrollInPane } from '../scrollInPane'
import { useCoarsePointer } from '../splitNav'
import { fw, t } from '../styles/ui'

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

const icon = (I: Icon, err = false) => <I aria-hidden="true" {...stylex.props(s.icon, err ? s.iconErr : s.iconMuted)} />

// Pesan kosong satu kalimat dengan figur Query; palette Astryx tidak punya slot aksi di sini.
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
            icon: <DeviceIcon type={p.type} label={false} xstyle={[s.icon, s.iconMuted]} />,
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
        { href: '/log', label: 'Log', keywords: 'syslog aktivitas audit perubahan peta', icon: ScrollText },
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
      if (useEditor.getState().editing) {
        let n = 0
        for (const a of editorActions()) {
          if (!q && n >= 6) break
          if (!a.surfaces.includes('palette') || !a.enabled() || !matches(q, [a.label, a.keywords, a.group])) continue
          n++
          add({
            id: `editor:${a.id}`,
            label: a.label,
            group: 'Editor',
            meta: a.group,
            icon: icon(a.icon ?? MousePointer2),
            shortcut: actionKbd(a),
            run: () => {
              close()
              a.run()
            },
          })
        }
      }

      lastRef.current = out
      return out
    }
    return {
      // Query awal dipakai selama pengguna belum mengetik; begitu diubah, seedRef dikosongkan.
      bootstrap: () => build(seedRef.current),
      search: (query) => build(query),
    }
  }, [alarms, cycleTheme, data, live, maint, role, themeMode])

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
    <AstryxCommandPalette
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
      // Jari: petunjuk papan ketik tidak berguna; fragmen kosong (undefined memunculkan footer bawaan Astryx)
      footer={coarse ? <></> : (
        <CommandPaletteFooter>
          <span {...stylex.props(t.micro, s.hints)}>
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
  // Ketikan pertama tidak boleh hilang selama animasi buka: huruf yang jatuh di luar isian (sebelum Astryx memindahkan fokus)
  // ditambahkan ke query lalu fokus dipindah ke isian. Fokus tidak direbut lebih awal: Astryx mencatat pemicu untuk Esc.
  useLayoutEffect(() => {
    const field = () => document.querySelector<HTMLInputElement>('.astryx-dialog[aria-label="Pencarian cepat"] input')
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
  // Query awal yang terlambat (dibaca ulang saat commit) diteruskan ke pencarian Astryx
  useEffect(() => {
    if (synced.current === value) return
    synced.current = value
    ctx?.setSearch(value)
  }, [ctx, value])
  // Hasil teratas aktif sejak buka dan tiap query baru (Astryx mengosongkan sorotan per query), jadi Enter langsung membuka hasil teratas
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

function PaletteRow({ item, isSelected }: { item: PaletteItem; isSelected: boolean }) {
  const a = item.auxiliaryData
  return (
    // Item Astryx sudah memberi padding 8px/12px; baris ini tanpa padding sendiri supaya tinggi total sekitar 44 sampai 52px (H27)
    <div {...stylex.props(s.row, isSelected && s.rowSel)}>
      {a?.icon}
      <span {...stylex.props(s.col)}>
        <span title={item.label} {...stylex.props(t.body, fw.title, s.fg, s.wrap)}>{item.label}</span>
        {a?.meta && <span title={typeof a.meta === 'string' ? a.meta : undefined} {...stylex.props(t.caption, s.meta)}>{a.meta}</span>}
      </span>
      {a?.shortcut && <Kbd keys={a.shortcut} />}
      {a?.status && (
        <span {...stylex.props(t.caption, s.status)}>
          <StatusDot variant={a.status.tone} label={a.status.text} />
          <span aria-hidden="true">{a.status.text}</span>
        </span>
      )}
    </div>
  )
}

const s = stylex.create({
  icon: { width: '1rem', height: '1rem', flexShrink: 0 },
  iconMuted: { color: c.muted },
  iconErr: { color: c.error },
  // Petunjuk papan ketik tidak berguna di layar sentuh
  hints: { display: { default: 'flex', '@media (pointer: coarse)': 'none' }, flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', color: c.subtle },
  row: { display: 'flex', minHeight: '2.25rem', width: '100%', alignItems: 'center', gap: '0.75rem' },
  // Isian baris aktif ada di tokens.css (.astryx-command-palette-item[data-highlighted]); di sini hanya warna teks
  rowSel: { color: c.fg },
  col: { display: 'flex', minWidth: 0, flex: 1, flexDirection: 'column' },
  fg: { color: c.fg },
  wrap: { overflowWrap: 'anywhere' },
  // Meta boleh dua baris: lokasi panjang tak dipotong di tengah kata
  meta: { color: c.muted, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' },
  status: { display: 'flex', flexShrink: 0, alignItems: 'center', gap: '0.375rem', color: c.muted },
})
