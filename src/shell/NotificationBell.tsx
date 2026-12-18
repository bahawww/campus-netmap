// Notifikasi (token B, mockup 18 Des): lonceng di topbar dengan titik merah. Desktop popover 440, ponsel halaman penuh
// di atas navbar bawah. Alarm kritis baru tampil sebagai toast (CriticalAlarm.tsx).
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Button, IconButton, Popover, Tab, TabList } from '../ui'
import { cn } from '../ui/cn'
import { alarmAction, isOpen, useAlarms } from '../alarms'
import { ArrowLeft, ArrowRight, AtSign, Bell, Check, CheckCircle2, MapPin, TriangleAlert, Wrench } from '../icons'
import { markRead, needsAction, notifTitle, snooze, startNotifications, useNotifications, type Notif } from '../notifications'
import { onLinkClick } from '../router'
import { canAck, channelSummary, isToday, meta, openMap, shortTime, useNow } from './notifUtil'
import { useEditRail } from './editRail'
import { usePhone } from './phone'

const FULL = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' })
const When = ({ t, now }: { t: number; now: number }) => (
  <time dateTime={new Date(t).toISOString()} title={FULL.format(t)} className="shrink-0 text-hint whitespace-nowrap text-text-tertiary tabular-nums slashed-zero">{shortTime(t, now)}</time>
)

type TabKey = 'semua' | 'alarm' | 'mention' | 'system'
const TABS: { value: TabKey; label: string }[] = [{ value: 'semua', label: 'Semua' }, { value: 'alarm', label: 'Alarm' }, { value: 'mention', label: 'Disebut' }, { value: 'system', label: 'Sistem' }]
const inTab = (n: Notif, t: TabKey) => t === 'semua' || n.kind === t

// Ikon jenis dalam lingkaran 32: alarm kritis merah, alarm lain kuning, pulih hijau, sebutan dan sistem netral
function KindIcon({ n }: { n: Notif }) {
  const recovered = n.kind === 'system' && n.title.endsWith(' pulih')
  const I = n.kind === 'alarm' ? TriangleAlert : n.kind === 'mention' ? AtSign : recovered ? CheckCircle2 : Wrench
  const tone = n.kind === 'alarm'
    ? (n.critical ? 'bg-surface-error text-error' : 'bg-surface-warning text-warning')
    : recovered ? 'bg-surface-success text-success' : 'bg-background-muted text-muted'
  return <span aria-hidden="true" className={cn('flex size-8 shrink-0 items-center justify-center rounded-full', tone)}><I className="size-4" /></span>
}

// Kerangka baris: titik belum dibaca di talang kiri, ikon 32, judul + waktu, meta, isi tambahan (aksi)
function RowBody({ n, now, children }: { n: Notif; now: number; children?: ReactNode }) {
  const sub = [meta(n), n.snoozed ? 'ditunda' : ''].filter(Boolean).join(' · ')
  return (
    <>
      {!n.read && <span aria-hidden="true" className="absolute top-6 left-2 size-2 rounded-full bg-accent" />}
      <KindIcon n={n} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-baseline gap-3">
          <span className="min-w-0 flex-1 text-body font-title wrap-anywhere text-fg">{notifTitle(n)}{!n.read && <span className="sr-only"> (belum dibaca)</span>}</span>
          <When t={n.t} now={now} />
        </span>
        {sub && <span className="text-caption wrap-anywhere text-muted tabular-nums">{sub}</span>}
        {children}
      </span>
    </>
  )
}

// Perlu tindakan: baris pertama membawa aksi lengkap (Akui ink, Buka di peta, Tunda 1 jam); baris berikutnya satu aksi,
// supaya panel bukan dinding kapsul dan hanya ada satu tombol utama
function ActionRow({ n, now, full, onNavigate }: { n: Notif; now: number; full: boolean; onNavigate: () => void }) {
  const ack = canAck() && n.alarm_id !== null
  return (
    <li className="relative flex gap-3 px-5 py-3">
      <RowBody n={n} now={now}>
        <span className="mt-3 flex flex-wrap gap-2">
          {ack && <Button size="sm" variant={full ? 'primary' : 'secondary'} label="Akui" icon={full ? <Check aria-hidden="true" className="size-4" /> : undefined} onClick={() => { alarmAction(n.alarm_id!, 'ack'); markRead([n.id]) }} />}
          {(full || !ack) && <Button size="sm" variant="secondary" label="Buka di peta" icon={<MapPin aria-hidden="true" className="size-4" />} onClick={() => { markRead([n.id]); onNavigate(); openMap(n) }} />}
          {full && <Button size="sm" variant="ghost" label="Tunda 1 jam" onClick={() => snooze(n.id)} />}
        </span>
      </RowBody>
    </li>
  )
}

function PastRow({ n, now, onNavigate }: { n: Notif; now: number; onNavigate: () => void }) {
  return (
    <li>
      {/* native: seluruh baris daftar bisa diketuk (tandai dibaca, buka peta bila ada perangkat), bukan tombol aksi */}
      <button type="button" style={{ font: 'inherit' }} className="relative flex w-full cursor-pointer gap-3 border-0 bg-transparent px-5 py-3 text-left hover:bg-background-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent" onClick={() => { markRead([n.id]); if (n.device) { onNavigate(); openMap(n) } }}>
        <RowBody n={n} now={now} />
      </button>
    </li>
  )
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="border-b border-hairline last:border-b-0">
    <h3 className="m-0 px-5 pt-3 pb-1 text-hint font-title text-text-tertiary">{title}</h3>
    <ul className="m-0 list-none divide-y divide-hairline p-0">{children}</ul>
  </section>
)

// Jumlah belum dibaca per tab: kapsul 20, tab terpilih ink
const Count = ({ n, on }: { n: number; on: boolean }) => (
  <span aria-hidden="true" className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-pill px-1 text-hint font-title tabular-nums', on ? 'bg-ink text-on-ink' : 'bg-background-muted text-muted')}>{n > 99 ? '99+' : n}</span>
)

// Tautan teks aksen (Tandai semua dibaca, Lihat semua alarm): garis bawah saat hover, cincin fokus aksen
const LINK = 'inline-flex cursor-pointer items-center gap-1 rounded-chip border-0 bg-transparent p-0 text-accent no-underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default disabled:text-text-disabled disabled:no-underline'
const LINK_H = 'h-8 coarse:h-11'

function Panel({ phone, onNavigate, onClose }: { phone: boolean; onNavigate: () => void; onClose: () => void }) {
  const items = useNotifications((st) => st.items)
  const channels = useNotifications((st) => st.channels)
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
  const title = <h2 id={headingId} ref={heading} tabIndex={-1} className={cn('m-0 min-w-0 text-title font-title text-fg outline-none', phone ? 'text-center' : 'flex-1')}>Notifikasi</h2>

  return (
    <div role={phone ? 'dialog' : undefined} aria-modal={phone ? false : undefined} aria-labelledby={phone ? headingId : undefined} className={cn('flex min-h-0 flex-col text-fg', phone && 'h-full')}>
      {phone ? (
        // Ponsel: kepala halaman (kembali, judul di tengah); kolom kanan kosong menyeimbangkan tombol kembali
        <div className="grid h-14 shrink-0 grid-cols-3 items-center px-2">
          <span className="justify-self-start"><IconButton size="md" variant="ghost" label="Kembali" icon={<ArrowLeft aria-hidden="true" className="size-5" />} onClick={onClose} /></span>
          {title}
          <span />
        </div>
      ) : (
        <div className="flex items-center gap-2 pt-4 pr-4 pl-5">{title}{markAll}</div>
      )}

      <div className={cn('shrink-0 border-b border-hairline px-4', !phone && 'mt-2')}>
        <TabList aria-label="Jenis notifikasi" value={tab} onChange={(v) => setTab(v as TabKey)}>
          {TABS.map((t) => { const c = unread(t.value); return <Tab key={t.value} value={t.value} label={t.label} endContent={c > 0 ? <Count n={c} on={tab === t.value} /> : undefined} /> })}
        </TabList>
      </div>

      <div className={cn('overflow-y-auto overscroll-contain', phone ? 'min-h-0 flex-1' : 'max-h-110')} style={phone ? undefined : { maxHeight: 'min(440px, 60dvh)' }}>
        {!rows.length && <p className="m-0 px-5 py-12 text-center text-body text-muted">Belum ada notifikasi di sini.</p>}
        {todo.length > 0 && <Group title="Perlu tindakan">{todo.map((n, i) => <ActionRow key={n.id} n={n} now={now} full={i === 0} onNavigate={onNavigate} />)}</Group>}
        {today.length > 0 && <Group title="Hari ini">{today.map((n) => <PastRow key={n.id} n={n} now={now} onNavigate={onNavigate} />)}</Group>}
        {older.length > 0 && <Group title="Sebelumnya">{older.map((n) => <PastRow key={n.id} n={n} now={now} onNavigate={onNavigate} />)}</Group>}
        {phone && rows.length > 0 && <div className="flex justify-center py-4">{markAll}</div>}
      </div>

      {/* Kaki: jalan pintas ke halaman Alarm (selalu ada) dan ringkasan kanal; ringkasan membuka keterangan pengaturan di tempat */}
      <div className="shrink-0 border-t border-hairline px-5 py-1">
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <a href="/alarm" onClick={(e) => { onLinkClick(e); onNavigate() }} className={cn(LINK, phone ? 'h-12 text-body' : cn(LINK_H, 'text-caption'))}>
            <span>Lihat semua alarm{openAlarms > 0 ? ` (${openAlarms} terbuka)` : ''}</span>
            <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
          </a>
          {channels && (
            <button type="button" aria-expanded={help} aria-controls={helpId} onClick={() => setHelp((v) => !v)} className={cn(LINK, LINK_H, 'text-hint text-text-tertiary tabular-nums')}>
              {channelSummary(channels)}
            </button>
          )}
        </div>
        {channels && help && (
          <p id={helpId} className="m-0 pb-2 text-hint wrap-anywhere text-muted">
            Kanal diatur admin server: NETMAP_TELEGRAM_TOKEN dan NETMAP_TELEGRAM_CHAT, jam tenang NETMAP_QUIET_HOURS (mis. 22-06). Email belum tersedia.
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div data-notif-page className={cn('fixed inset-x-0 top-0 z-modal flex flex-col bg-bg enter', navHidden ? 'bottom-0' : 'bottom-16 border-b border-hairline short:bottom-14')} style={{ paddingTop: 'env(safe-area-inset-top)', marginBottom: navHidden ? undefined : 'env(safe-area-inset-bottom)' }}>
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
  useEffect(() => startNotifications(), [])
  const label = unread ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'
  const closePage = useCallback(() => { setOpen(false); requestAnimationFrame(() => bell.current?.querySelector('button')?.focus()) }, [])
  const trigger = (
    // Titik merah 8 dengan cincin 2 warna bilah (mockup); jumlahnya ada di nama aksesibel. Terbuka: isian tersier
    <span ref={bell} data-bell className="relative inline-flex rounded-pill ui-trigger-open">
      <IconButton label={label} variant="ghost" size="md" icon={<Bell aria-hidden="true" className="size-5" />} onClick={phone ? () => setOpen(true) : undefined} />
      {unread > 0 && <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 size-2 rounded-full bg-error-dot ring-2 ring-bar coarse:top-3 coarse:right-3" />}
    </span>
  )
  if (phone) return <>{trigger}{open && <PhonePage onClose={closePage} />}</>
  return (
    <Popover label="Notifikasi" placement="below" alignment="end" width={440} isOpen={open} onOpenChange={setOpen} hasCloseButton={false} hasAutoFocus={false}
      // Popover memberi p-3; panel mengisi sampai tepi (garis pemisah penuh lebar seperti mockup)
      content={open && <div className="-m-3"><Panel phone={false} onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} /></div>}>
      {trigger}
    </Popover>
  )
}
