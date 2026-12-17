// Notifikasi F: lonceng di topbar. Desktop popover, ponsel bottom sheet. Alarm kritis juga tampil sebagai kapsul di bilah atas (CriticalAlarm.tsx).
import { useEffect, useRef, useState } from 'react'
import { BottomSheet, Button, IconButton, Popover, SegmentedControl, SegmentedControlItem, Timestamp } from '../ui'
import { cn } from '../ui/cn'
import { alarmAction, isOpen, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { AtSign, Bell, CheckCircle2, ChevronRight, TriangleAlert, Wrench } from '../icons'
import { markRead, needsAction, notifTitle, snooze, startNotifications, useNotifications, type Notif } from '../notifications'
import { navigate, onLinkClick } from '../router'
import { usePhone } from './phone'
import { ChipRow } from '../components/ChipRow'

export const canAck = () => { const r = useMe.getState().role; return r === 'editor' || r === 'admin' }
export const openMap = (n: Notif) => navigate(n.device ? `/digital-twin?node=${encodeURIComponent(n.device)}` : '/alarm')
export const meta = (n: Notif) => [n.affected ? `${n.affected} perangkat ikut terputus` : n.body, n.where].filter(Boolean).join(' · ')


type Tab = 'semua' | 'alarm' | 'mention' | 'system'
const TABS: { value: Tab; label: string }[] = [{ value: 'semua', label: 'Semua' }, { value: 'alarm', label: 'Alarm' }, { value: 'mention', label: 'Disebut' }, { value: 'system', label: 'Sistem' }]
const inTab = (n: Notif, t: Tab) => t === 'semua' || n.kind === t

const ICON = 'relative top-0.5 size-4 shrink-0 text-muted'
const ICON_FLAT = 'size-4 shrink-0 text-muted'

// Baris pertama membawa aksi lengkap; baris berikutnya hanya Akui (ketuk judul membuka peta), supaya popover bukan dinding pil
function ActionRow({ n, onNavigate, full }: { n: Notif; onNavigate: () => void; full: boolean }) {
  const size = 'sm'
  const ack = canAck() && n.alarm_id !== null
  return (
    <li className="flex gap-2 px-3 py-2">
      <TriangleAlert aria-hidden="true" className={cn(ICON, 'text-error')} />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className={cn('min-w-0 wrap-anywhere text-fg', !n.read && 'font-title')}>{notifTitle(n)}</span>
          <span className="shrink-0 text-caption text-muted"><Timestamp value={n.t / 1000} format="relative" isLive /></span>
        </div>
        {meta(n) && <span className="text-caption wrap-anywhere text-muted">{meta(n)}</span>}
        {/* Satu bentuk untuk setiap aksi baris: pil sekunder (sama dengan popover alarm kritis) */}
        <div className="mt-1 flex flex-wrap gap-2">
          {ack && <Button size={size} variant="secondary" label="Akui" onClick={() => { alarmAction(n.alarm_id!, 'ack'); markRead([n.id]) }} />}
          {(full || !ack) && <Button size={size} variant="secondary" label="Buka di peta" onClick={() => { markRead([n.id]); onNavigate(); openMap(n) }} />}
          {full && <Button size={size} variant="secondary" label="Tunda 1 jam" onClick={() => snooze(n.id)} />}
        </div>
      </div>
    </li>
  )
}

const KIND_ICON = { alarm: TriangleAlert, mention: AtSign, system: Wrench } as const

function PastRow({ n, onNavigate }: { n: Notif; onNavigate: () => void }) {
  const recovered = n.title.endsWith(' pulih')
  const I = recovered ? CheckCircle2 : KIND_ICON[n.kind]
  return (
    <li>
      {/* native: baris daftar notifikasi, bukan tombol aksi */}
      <button type="button" style={{ font: 'inherit' }} className="flex min-h-0 w-full max-lg:min-h-12 cursor-pointer gap-2 rounded-ctl border-0 bg-transparent px-3 py-2 text-left hover:bg-background-muted -outline-offset-2 outline-accent" onClick={() => { markRead([n.id]); if (n.device) { onNavigate(); openMap(n) } }}>
        <I aria-hidden="true" className={cn(ICON, recovered && 'text-success')} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-baseline justify-between gap-2">
            <span className={cn('min-w-0 wrap-anywhere text-fg', !n.read && 'font-title')}>{notifTitle(n)}{!n.read && <span className="inline-block rounded-pill bg-accent align-middle" style={{ width: 6, height: 6, marginInlineStart: 'calc(var(--spacing) * 1.5)' }} />}</span>
            <span className="shrink-0 text-caption text-muted"><Timestamp value={n.t / 1000} format="relative" isLive hasTooltip={false} /></span>
          </span>
          {meta(n) && <span className="text-caption wrap-anywhere text-muted">{meta(n)}{n.snoozed ? ' · ditunda' : ''}</span>}
        </span>
      </button>
    </li>
  )
}

function Panel({ onNavigate, phone }: { onNavigate: () => void; phone: boolean }) {
  const items = useNotifications((st) => st.items)
  const channels = useNotifications((st) => st.channels)
  const active = useAlarms((st) => st.active)
  const [tab, setTab] = useState<Tab>('semua')
  const [help, setHelp] = useState(false)
  const openAlarms = active.filter(isOpen).length
  const rows = items.filter((n) => inTab(n, tab))
  const todo = rows.filter((n) => needsAction(n, active))
  const past = rows.filter((n) => !needsAction(n, active))
  // Fokus awal di judul, bukan di "Tandai semua dibaca": Enter/Spasi kedua tidak boleh menandai semuanya tanpa sengaja
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (!phone) heading.current?.focus() }, [phone])
  // Alarm tidak lagi di navbar bawah ponsel; jalan pintas ke halaman Alarm selalu terlihat. Ponsel: aksi lengket di dasar sheet
  const allLink = (
      <a href="/alarm" onClick={(e) => { onLinkClick(e); onNavigate() }} className={cn('flex min-h-11 cursor-pointer items-center gap-2 border-t border-border px-3 font-title text-accent no-underline hover:bg-background-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent', phone && 'min-h-12 bg-surface text-body-lg')} style={phone ? { paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.5rem)' } : undefined}>
        <TriangleAlert aria-hidden="true" className={cn(ICON_FLAT, 'text-inherit')} />
        <span className="min-w-0 flex-1 wrap-anywhere">Lihat semua alarm{openAlarms > 0 ? ` (${openAlarms} terbuka)` : ''}</span>
        <ChevronRight aria-hidden="true" className={cn(ICON_FLAT, 'text-inherit')} />
      </a>
  )
  return (
    // Ponsel: kontrol Astryx ikut ukuran sentuh walau layar tidak melapor pointer: coarse (44 standar, 48 utama)
    <div className={cn('flex min-h-0 flex-col', phone && 'nm-phone-ctl h-full')}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1">
        <h2 ref={heading} tabIndex={-1} className="m-0 text-title font-title text-fg outline-none">Notifikasi</h2>
        <Button size="sm" variant="ghost" label="Tandai semua dibaca" isDisabled={!items.some((n) => !n.read)} onClick={() => markRead('all')} />
      </div>
      <div className="px-3 pb-2">
        {/* Tanpa angka per tab: jumlah riwayat ('Alarm 18') bertabrakan dengan lencana alarm terbuka di menu samping */}
        {phone ? <ChipRow label="Jenis notifikasi" value={tab} onChange={setTab} chips={TABS} /> : (
          <SegmentedControl label="Jenis notifikasi" size="sm" layout="fill" value={tab} onChange={(v) => setTab(v as Tab)}>
            {TABS.map((t) => <SegmentedControlItem key={t.value} value={t.value} label={t.label} />)}
          </SegmentedControl>
        )}
      </div>
      {!phone && allLink}
      <div className={cn('overflow-y-auto border-t border-border', phone ? 'min-h-0 flex-1' : 'max-h-110')} style={phone ? undefined : { maxHeight: 'min(440px, 60dvh)' }}>
        {!rows.length && <p className="m-0 p-6 text-center text-muted">Belum ada notifikasi di sini.</p>}
        {todo.length > 0 && (
          <>
            <h3 className="m-0 px-3 pt-2 pb-1 text-caption font-title text-muted">Perlu tindakan</h3>
            <ul className="m-0 list-none p-0">{todo.map((n, i) => <ActionRow key={n.id} n={n} full={i === 0} onNavigate={onNavigate} />)}</ul>
          </>
        )}
        {past.length > 0 && (
          <>
            <h3 className="m-0 px-3 pt-2 pb-1 text-caption font-title text-muted">Sebelumnya</h3>
            <ul className="m-0 list-none p-0">{past.map((n) => <PastRow key={n.id} n={n} onNavigate={onNavigate} />)}</ul>
          </>
        )}
      </div>
      {channels && (
        <div className="border-t border-border px-3 py-1">
          {/* native: satu baris grup ala iOS (judul, ringkasan, chevron) yang membuka keterangan pengaturan di tempat */}
          <button type="button" style={{ font: 'inherit' }} aria-expanded={help} onClick={() => setHelp((v) => !v)} className="flex min-h-11 max-lg:min-h-12 w-full cursor-pointer items-center gap-2 rounded-ctl border-0 bg-transparent py-2 text-left -outline-offset-2 outline-accent">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="min-w-0 wrap-anywhere text-fg">Kanal & jam tenang</span>
              <span className="text-caption wrap-anywhere text-muted">
                {[`Telegram ${channels.telegram ? 'aktif' : 'belum diatur'}`, 'Email belum tersedia', channels.quiet ? `Tenang ${channels.quiet.split('-').map((h) => `${h.padStart(2, '0')}.00`).join('–')}` : 'Tanpa jam tenang'].join(' · ')}
              </span>
            </span>
            <ChevronRight aria-hidden="true" className={cn(ICON_FLAT, 'transition-transform duration-200 ease-out', help && 'rotate-90')} />
          </button>
          {help && <p className="m-0 pb-2 text-caption wrap-anywhere text-muted">Kanal diatur admin server: NETMAP_TELEGRAM_TOKEN dan NETMAP_TELEGRAM_CHAT, jam tenang NETMAP_QUIET_HOURS (mis. 22-06).</p>}
        </div>
      )}
      {phone && allLink}
    </div>
  )
}

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const phone = usePhone()
  const items = useNotifications((st) => st.items)
  const unread = items.filter((n) => !n.read).length
  useEffect(() => startNotifications(), [])
  const label = unread ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'
  const trigger = (
    <span data-bell className={cn('relative inline-flex', phone && 'nm-phone-ctl')}>
      <span className="inline-flex overflow-hidden rounded-pill">
        <IconButton label={label} variant="ghost" size="md" icon={<Bell aria-hidden="true" className="size-5" />} onClick={phone ? () => setOpen(true) : undefined} />
      </span>
      {unread > 0 && <span aria-hidden="true" className="pointer-events-none absolute top-0.5 left-1/2 ml-px box-border h-4 min-w-4 rounded-pill bg-error-fill px-1 text-center text-micro leading-4 font-title text-on-fill tabular-nums ring-2 ring-bar coarse:top-1.5 max-lg:top-1.5">{unread > 99 ? '99+' : unread}</span>}
    </span>
  )
  if (phone) {
    return (
      <>
        {trigger}
        {open && (
          <BottomSheet isOpen onOpenChange={setOpen} label="Notifikasi" height="90dvh">
            <Panel phone onNavigate={() => setOpen(false)} />
          </BottomSheet>
        )}
      </>
    )
  }
  return (
    <Popover label="Notifikasi" placement="below" alignment="end" width={400} isOpen={open} onOpenChange={setOpen} hasCloseButton={false} hasAutoFocus={false}
      content={open && <Panel phone={false} onNavigate={() => setOpen(false)} />}>
      {trigger}
    </Popover>
  )
}
