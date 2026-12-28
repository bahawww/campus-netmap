// Notifikasi (token B, mockup notif-popover-light-1440 dan notif-list-light-390): lonceng di topbar dengan titik merah.
// Desktop popover 440, ponsel halaman penuh di atas navbar bawah. Alarm kritis baru tampil sebagai toast (CriticalAlarm.tsx).
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Settings } from '../icons'
import { Button, IconButton, Popover } from '../ui'
import { cn } from '../ui/cn'
import { FOCUS } from '../ui/control'
import { alarmAction, isOpen, useAlarms } from '../alarms'
import { ArrowLeft, ArrowRight, Bell, Check, CheckCircle2, MapPin, TriangleAlert, Wrench } from '../icons'
import { markRead, needsAction, notifTitle, snooze, useNotifications, type Notif } from '../notifications'
import { onLinkClick } from '../router'
import { affectedText, bellFocus, canAck, channelSummary, focusBell, isToday, openMap, shortTime, useNotifPage, useNow } from './notifUtil'
import { useEditRail } from './editRail'
import { usePhone } from './phone'

const FULL = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' })
const When = ({ t, now }: { t: number; now: number }) => (
  <time dateTime={new Date(t).toISOString()} title={FULL.format(t)} className="shrink-0 text-caption whitespace-nowrap text-fg-subtle tabular-nums slashed-zero">{shortTime(t, now)}</time>
)

type TabKey = 'semua' | 'alarm' | 'system'
const TABS: { value: TabKey; label: string }[] = [{ value: 'semua', label: 'Semua' }, { value: 'alarm', label: 'Alarm' }, { value: 'system', label: 'Sistem' }]
const inTab = (n: Notif, t: TabKey) => t === 'semua' || n.kind === t

// Ikon jenis dalam lingkaran 32: alarm kritis merah, alarm lain kuning, pulih hijau, sistem netral
function KindIcon({ n }: { n: Notif }) {
  const recovered = n.kind === 'system' && n.title.endsWith(' pulih')
  const I = n.kind === 'alarm' ? TriangleAlert : recovered ? CheckCircle2 : Wrench
  const tone = n.kind === 'alarm'
    ? (n.critical ? 'text-status-danger' : 'text-status-warn')
    : 'text-fg-muted'
  return <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-full bg-surface-subtle', tone)}><I className="size-4" /></span>
}

// Baris lokasi (mockup): "[IP · ]Lantai 1 · LB.03 · ◌ 4 perangkat ikut terputus". Lingkar putus-putus = status Terputus
// (StatusDot disconnected), dekoratif karena teksnya sudah menyebut terputus. Tanpa dampak: isi notifikasi.
export function NotifMeta({ n, lead, extra, className }: { n: Notif; lead?: string | null; extra?: string; className?: string }) {
  const head = [lead, n.where].filter(Boolean).join(', ')
  const tail = n.affected ? affectedText(n.affected) : n.body
  if (!head && !tail && !extra) return null
  return (
    <span className={cn('text-caption wrap-anywhere text-fg-muted tabular-nums slashed-zero', className)}>
      {head}
      {head && tail && ', '}
      {n.affected > 0 && <span aria-hidden="true" className="mr-1 inline-block size-2 rounded-full border border-dashed border-line-strong align-middle" />}
      {tail}
      {extra && (head || tail) && ', '}
      {extra}
    </span>
  )
}

// Kerangka baris: titik belum dibaca di talang kiri, ikon 32, judul + waktu, meta, isi tambahan (aksi)
function RowBody({ n, now, children }: { n: Notif; now: number; children?: ReactNode }) {
  return (
    <>
      {!n.read && <span aria-hidden="true" className="absolute top-6 left-2 size-2 rounded-full bg-interactive" />}
      <KindIcon n={n} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 text-body font-emphasis wrap-anywhere text-fg">{notifTitle(n)}{!n.read && <span className="sr-only"> (belum dibaca)</span>}</span>
          <When t={n.t} now={now} />
        </span>
        <NotifMeta n={n} extra={n.snoozed ? 'ditunda' : undefined} />
        {children}
      </span>
    </>
  )
}

// Perlu tindakan (mockup): baris pertama Akui ink + Buka di peta + Tunda 1 jam; baris berikutnya Akui dan Buka di peta
// bergaris, jadi hanya ada satu tombol utama. Ponsel: Akui + Buka di peta saja (mockup notif-list-light-390); Tunda 1 jam
// di ponsel ada di kaki toast alarm kritis.
function ActionRow({ n, now, full, phone, onNavigate }: { n: Notif; now: number; full: boolean; phone: boolean; onNavigate: () => void }) {
  const ack = canAck() && n.alarm_id !== null
  return (
    <li className={cn('relative flex gap-3 py-3', phone ? 'px-4' : 'px-5')}>
      <RowBody n={n} now={now}>
        <span className="mt-3 flex flex-wrap items-center gap-2">
          {ack && <Button size="sm" variant={full ? 'primary' : 'secondary'} label="Confirm" icon={full ? <Check aria-hidden="true" className="size-4" /> : undefined} onClick={() => { alarmAction(n.alarm_id!, 'ack'); markRead([n.id]) }} />}
          <Button size="sm" variant="secondary" label="Buka di peta" icon={<MapPin aria-hidden="true" className="size-4" />} onClick={() => { markRead([n.id]); onNavigate(); openMap(n) }} />
          {full && !phone && <Button size="sm" variant="ghost" label="Deny" aria-label="Deny, tunda 1 jam" tooltip="Tunda 1 jam" onClick={() => snooze(n.id)} />}
        </span>
      </RowBody>
    </li>
  )
}

function PastRow({ n, now, phone, onNavigate }: { n: Notif; now: number; phone: boolean; onNavigate: () => void }) {
  return (
    <li>
      {/* native: seluruh baris daftar bisa diketuk (tandai dibaca, buka peta bila ada perangkat), bukan tombol aksi */}
      <button type="button" style={{ font: 'inherit' }} className={cn('relative flex w-full cursor-pointer gap-3 border-0 bg-transparent py-3 text-left hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive', phone ? 'px-4' : 'px-5')} onClick={() => { markRead([n.id]); if (n.device) { onNavigate(); openMap(n) } }}>
        <RowBody n={n} now={now} />
      </button>
    </li>
  )
}

const Group = ({ title, children }: { title: string; phone?: boolean; children: ReactNode }) => (
  <section aria-label={title} className="border-b border-line last:border-b-0">
    <ul className="m-0 list-none divide-y divide-line p-0">{children}</ul>
  </section>
)

// Tab garis bawah (mockup): teks 14, terpilih teks utama medium + garis tinta 2 di bawah, jarak antartab 20. Aktivasi
// manual seperti TabList (panah/Home/End menggeser fokus, Enter/Spasi memilih). TabList src/ui berbentuk pil, bukan garis.
function UnderTabs({ value, onChange, tabs }: { value: TabKey; onChange: (v: TabKey) => void; tabs: { value: TabKey; label: string; count: number }[] }) {
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
    const list = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')]
    const at = list.findIndex((t) => t === document.activeElement)
    if (at < 0) return
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (at + (e.key === 'ArrowRight' ? 1 : -1) + list.length) % list.length
    e.preventDefault()
    list[next]!.focus()
  }
  return (
    <div role="tablist" aria-label="Jenis notifikasi" onKeyDown={onKeyDown} className="flex items-stretch gap-5 overflow-x-auto no-scrollbar">
      {tabs.map((t) => {
        const on = t.value === value
        return (
          <button key={t.value} type="button" role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onChange(t.value)}
            className={cn('relative flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-badge border-0 bg-transparent p-0 text-body whitespace-nowrap select-none coarse:h-11', on ? 'font-emphasis text-fg' : 'font-body text-fg-muted hover:text-fg', FOCUS)}>
            {/* Label kembar tak terlihat bercetak medium: lebar tab tidak berubah saat dipilih */}
            <span className="grid">
              <span className="col-start-1 row-start-1">{t.label}</span>
              <span aria-hidden="true" className="invisible col-start-1 row-start-1 font-emphasis">{t.label}</span>
            </span>
            {t.count > 0 && <Count n={t.count} on={on} />}
            {on && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-action" />}
          </button>
        )
      })}
    </div>
  )
}

// Jumlah belum dibaca per tab: kapsul 20, tab terpilih ink
const Count = ({ n, on }: { n: number; on: boolean }) => (
  <span aria-hidden="true" className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-pill px-1 text-caption font-emphasis tabular-nums', on ? 'bg-action text-on-action' : 'bg-surface-subtle text-fg-muted')}>{n > 99 ? '99+' : n}</span>
)

// Tautan teks aksen (Tandai semua dibaca, Lihat semua alarm): garis bawah saat hover, cincin fokus aksen
const LINK = 'inline-flex cursor-pointer items-center gap-1 rounded-badge border-0 bg-transparent p-0 text-interactive no-underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive disabled:cursor-default disabled:text-fg-disabled disabled:no-underline'
const LINK_H = 'h-8 coarse:h-11'

function Panel({ phone, onNavigate, onClose }: { phone: boolean; onNavigate: () => void; onClose: () => void }) {
  const items = useNotifications((st) => st.items)
  const channels = useNotifications((st) => st.channels)
  const quietNow = (channels as (typeof channels & { quietNow?: boolean }) | null)?.quietNow === true
  const active = useAlarms((st) => st.active)
  const now = useNow()
  const [tab, setTab] = useState<TabKey>('semua')
  const [help, setHelp] = useState(false)
  const headingId = useId()
  const helpId = useId()
  const openAlarms = active.filter(isOpen).length
  const rows = items.filter((n) => inTab(n, tab))
  const todo = rows.filter((n) => needsAction(n, active))
  const rest = rows.filter((n) => !needsAction(n, active))
  const today = rest.filter((n) => isToday(n.t, now))
  const older = rest.filter((n) => !isToday(n.t, now))
  const unread = (t: TabKey) => items.filter((n) => !n.read && inTab(n, t)).length
  const anyUnread = items.some((n) => !n.read)
  // Fokus awal di judul, bukan di "Tandai semua dibaca": Enter/Spasi kedua tidak boleh menandai semuanya tanpa sengaja
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])

  const markAll = <button type="button" className={cn(LINK, LINK_H, phone ? 'text-body' : 'text-caption')} disabled={!anyUnread} onClick={() => markRead('all')}>Tandai semua dibaca</button>
  const title = <h2 id={headingId} ref={heading} tabIndex={-1} className={cn('m-0 min-w-0 text-body font-emphasis text-fg outline-none', phone ? 'text-center' : 'flex-1')}>Notifikasi</h2>
  // Gerigi (mockup): membuka keterangan kanal dan jam tenang di kaki (diatur admin server, belum ada halaman pengaturan)
  const gear = channels
    ? <IconButton size="md" variant="ghost" label="Pengaturan notifikasi" aria-expanded={help} aria-controls={helpId} icon={<Settings aria-hidden="true" className="size-5" />} onClick={() => setHelp((v) => !v)} />
    : <span />

  return (
    <div role={phone ? 'dialog' : undefined} aria-modal={phone ? false : undefined} aria-labelledby={phone ? headingId : undefined} className={cn('flex min-h-0 flex-col text-fg', phone && 'h-full')}>
      {phone ? (
        // Ponsel: kepala halaman (kembali, judul di tengah); kolom kanan kosong menyeimbangkan tombol kembali
        <div className="grid h-13 shrink-0 grid-cols-3 items-center px-2">
          <span className="justify-self-start"><IconButton size="md" variant="ghost" label="Kembali" icon={<ArrowLeft aria-hidden="true" className="size-5" />} onClick={onClose} /></span>
          {title}
          <span className="justify-self-end">{gear}</span>
        </div>
      ) : (
        <div className="flex items-center gap-2 pt-4 pr-3 pl-5">{title}{markAll}{channels && gear}</div>
      )}

      <div className={cn('shrink-0 border-b border-line', phone ? 'px-4' : 'mt-1 px-5')}>
        <UnderTabs value={tab} onChange={setTab} tabs={TABS.map((t) => ({ ...t, count: unread(t.value) }))} />
      </div>

      {/* Desktop: daftar setinggi mockup (popover 700 di layar 900, daftar 560), dibatasi 62% tinggi layar */}
      <div className={cn('overflow-y-auto overscroll-contain', phone ? 'min-h-0 flex-1' : 'max-h-140')} style={phone ? undefined : { maxHeight: 'min(560px, 62dvh)' }}>
        {!rows.length && <p className="m-0 px-5 py-12 text-center text-body text-fg-muted">Belum ada notifikasi di sini.</p>}
        {todo.length > 0 && <Group title="Perlu tindakan" phone={phone}>{todo.map((n, i) => <ActionRow key={n.id} n={n} now={now} full={i === 0} phone={phone} onNavigate={onNavigate} />)}</Group>}
        {today.length > 0 && <Group title="Hari ini" phone={phone}>{today.map((n) => <PastRow key={n.id} n={n} now={now} phone={phone} onNavigate={onNavigate} />)}</Group>}
        {older.length > 0 && <Group title="Sebelumnya" phone={phone}>{older.map((n) => <PastRow key={n.id} n={n} now={now} phone={phone} onNavigate={onNavigate} />)}</Group>}
        {phone && rows.length > 0 && <div className="flex justify-center py-4">{markAll}</div>}
      </div>

      {/* Kaki: jalan pintas ke halaman Alarm (selalu ada) dan ringkasan kanal; ringkasan membuka keterangan pengaturan di tempat */}
      <div className={cn('shrink-0 border-t border-line py-1', phone ? 'px-4' : 'px-5')}>
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <a href="/alarm" onClick={(e) => { onLinkClick(e); onNavigate() }} className={cn(LINK, phone ? 'h-12 text-body' : cn(LINK_H, 'text-caption'))}>
            <span>Lihat semua alarm{openAlarms > 0 ? ` (${openAlarms} terbuka)` : ''}</span>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </a>
          {channels && (
            <button type="button" aria-expanded={help} aria-controls={helpId} onClick={() => setHelp((v) => !v)} className={cn(LINK, LINK_H, 'text-caption text-fg-subtle tabular-nums')}>
              {quietNow ? (channels.quiet ? `${channelSummary(channels)} (aktif)` : 'Jam tenang aktif') : channelSummary(channels)}
            </button>
          )}
        </div>
        {channels && help && (
          <p id={helpId} className="m-0 pb-2 text-caption wrap-anywhere text-fg-muted">
            {quietNow
              ? 'Notifikasi hanya tampil di aplikasi. Jam tenang sedang aktif, popup alarm kritis disembunyikan sementara. Atur lewat NETMAP_QUIET_HOURS (mis. 22-06).'
              : 'Notifikasi hanya tampil di aplikasi. Jam tenang tidak sedang aktif; diatur admin server lewat NETMAP_QUIET_HOURS (mis. 22-06).'}
          </p>
        )}
      </div>
    </div>
  )
}

// Ponsel: halaman penuh dari atas layar sampai navbar bawah (navbar tetap terlihat dan bisa diketuk). Esc dan Kembali menutup;
// fokus kembali ke lonceng.
function PhonePage({ onClose }: { onClose: () => void }) {
  const navHidden = useEditRail((st) => st.phone)
  // Halaman terbuka: toast alarm kritis ponsel disembunyikan (mockup notif-list-light-390), baris Perlu tindakan sudah memuat Akui
  useEffect(() => { useNotifPage.setState({ open: true }); return () => useNotifPage.setState({ open: false }) }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div data-notif-page className={cn('fixed inset-x-0 top-0 z-modal flex flex-col bg-canvas enter', navHidden ? 'bottom-0' : 'bottom-16 border-b border-line short:bottom-14')} style={{ paddingTop: 'env(safe-area-inset-top)', marginBottom: navHidden ? undefined : 'env(safe-area-inset-bottom)' }}>
      <Panel phone onNavigate={onClose} onClose={onClose} />
    </div>,
    document.body,
  )
}

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const phone = usePhone()
  const items = useNotifications((st) => st.items)
  const unread = items.filter((n) => !n.read).length
  const bell = useRef<HTMLSpanElement>(null)
  // Desktop: selama panel notifikasi terbuka toast alarm kritis disembunyikan (QA c3cc21c: toast menutupi kaki panel
  // "Lihat semua alarm"); panel memuat alarm yang sama dengan Akui. Ponsel memakai PhonePage.
  useEffect(() => { if (phone || !open) return; useNotifPage.setState({ open: true }); return () => useNotifPage.setState({ open: false }) }, [open, phone])
  const label = unread ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'
  // Kembali/Esc: fokus pulang ke lonceng tanpa membuka tooltipnya
  const closePage = useCallback(() => { setOpen(false); requestAnimationFrame(focusBell) }, [])
  const btn = <IconButton label={label} variant="ghost" size="md" className="ui-trigger-open" icon={<Bell aria-hidden="true" className="size-5" />} onFocus={bellFocus} onClick={phone ? () => setOpen(true) : undefined} />
  const dot = unread > 0 && <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 size-2 rounded-full bg-status-danger-dot ring-2 ring-canvas coarse:top-3 coarse:right-3" />
  if (phone) return <><span ref={bell} data-bell className="relative inline-flex rounded-pill">{btn}{dot}</span>{open && <PhonePage onClose={closePage} />}</>
  return (
    // Titik merah 8 dengan cincin 2 warna bilah (mockup); jumlahnya ada di nama aksesibel. Terbuka: isian tersier
    <span ref={bell} data-bell className="relative inline-flex rounded-pill">
      <Popover label="Notifikasi" placement="below" alignment="end" width={440} padding={0} className="overflow-clip" isOpen={open} onOpenChange={setOpen} hasCloseButton={false} hasAutoFocus={false}
        // Tanpa padding panel: garis pemisah dan sorotan baris penuh lebar sampai tepi (mockup notif-popover); sudut 16 memotong isi
        content={open && <Panel phone={false} onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} />}>
        {btn}
      </Popover>
      {dot}
    </span>
  )
}
