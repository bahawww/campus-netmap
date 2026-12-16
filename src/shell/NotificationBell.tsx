// Notifikasi F: lonceng di topbar. Desktop popover, ponsel bottom sheet. Alarm kritis juga tampil sebagai kapsul di bilah atas (CriticalAlarm.tsx).
import { useEffect, useRef, useState } from 'react'
import { withClass } from '../styles/ui'
import { BottomSheet } from '@astryxdesign/core/BottomSheet'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Popover } from '@astryxdesign/core/Popover'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Timestamp } from '@astryxdesign/core/Timestamp'
import { colorVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { alarmAction, isOpen, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { AtSign, Bell, CheckCircle2, ChevronRight, TriangleAlert, Wrench } from '../icons'
import { markRead, needsAction, notifTitle, snooze, startNotifications, useNotifications, type Notif } from '../notifications'
import { navigate, onLinkClick } from '../router'
import { bp, r } from '../styles/app.stylex'
import { usePhone } from './phone'
import { ChipRow } from '../components/ChipRow'

export const canAck = () => { const r = useMe.getState().role; return r === 'editor' || r === 'admin' }
export const openMap = (n: Notif) => navigate(n.device ? `/digital-twin?node=${encodeURIComponent(n.device)}` : '/alarm')
export const meta = (n: Notif) => [n.affected ? `${n.affected} perangkat ikut terputus` : n.body, n.where].filter(Boolean).join(' · ')


type Tab = 'semua' | 'alarm' | 'mention' | 'system'
const TABS: { value: Tab; label: string }[] = [{ value: 'semua', label: 'Semua' }, { value: 'alarm', label: 'Alarm' }, { value: 'mention', label: 'Disebut' }, { value: 'system', label: 'Sistem' }]
const inTab = (n: Notif, t: Tab) => t === 'semua' || n.kind === t

// Baris pertama membawa aksi lengkap; baris berikutnya hanya Akui (ketuk judul membuka peta), supaya popover bukan dinding pil
function ActionRow({ n, onNavigate, full }: { n: Notif; onNavigate: () => void; full: boolean }) {
  const size = 'sm'
  const ack = canAck() && n.alarm_id !== null
  return (
    <li {...stylex.props(s.action)}>
      <TriangleAlert aria-hidden="true" {...stylex.props(s.icon, s.down)} />
      <div {...stylex.props(s.text)}>
        <div {...stylex.props(s.line)}>
          <span {...stylex.props(s.title, !n.read && s.unread)}>{notifTitle(n)}</span>
          <span {...stylex.props(s.time)}><Timestamp value={n.t / 1000} format="relative" isLive /></span>
        </div>
        {meta(n) && <span {...stylex.props(s.meta)}>{meta(n)}</span>}
        {/* Satu bentuk untuk setiap aksi baris: pil sekunder (sama dengan popover alarm kritis) */}
        <div {...stylex.props(s.buttons)}>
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
      <button type="button" {...stylex.props(s.past)} onClick={() => { markRead([n.id]); if (n.device) { onNavigate(); openMap(n) } }}>
        <I aria-hidden="true" {...stylex.props(s.icon, recovered && s.up)} />
        <span {...stylex.props(s.text)}>
          <span {...stylex.props(s.line)}>
            <span {...stylex.props(s.title, !n.read && s.unread)}>{notifTitle(n)}{!n.read && <span {...stylex.props(s.dot)} />}</span>
            <span {...stylex.props(s.time)}><Timestamp value={n.t / 1000} format="relative" isLive hasTooltip={false} /></span>
          </span>
          {meta(n) && <span {...stylex.props(s.meta)}>{meta(n)}{n.snoozed ? ' · ditunda' : ''}</span>}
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
      <a href="/alarm" onClick={(e) => { onLinkClick(e); onNavigate() }} {...stylex.props(s.allAlarms, phone && s.allPhone)}>
        <TriangleAlert aria-hidden="true" {...stylex.props(s.icon, s.allIcon)} />
        <span {...stylex.props(s.allText)}>Lihat semua alarm{openAlarms > 0 ? ` (${openAlarms} terbuka)` : ''}</span>
        <ChevronRight aria-hidden="true" {...stylex.props(s.icon, s.allIcon)} />
      </a>
  )
  return (
    // Ponsel: kontrol Astryx ikut ukuran sentuh walau layar tidak melapor pointer: coarse (44 standar, 48 utama)
    <div {...withClass(phone && 'nm-phone-ctl', stylex.props(s.panel, phone && s.sheet))}>
      <div {...stylex.props(s.head)}>
        <h2 ref={heading} tabIndex={-1} {...stylex.props(s.h)}>Notifikasi</h2>
        <Button size="sm" variant="ghost" label="Tandai semua dibaca" isDisabled={!items.some((n) => !n.read)} onClick={() => markRead('all')} />
      </div>
      <div {...stylex.props(s.tabs)}>
        {/* Tanpa angka per tab: jumlah riwayat ('Alarm 18') bertabrakan dengan lencana alarm terbuka di menu samping */}
        {phone ? <ChipRow label="Jenis notifikasi" value={tab} onChange={setTab} chips={TABS} /> : (
          <SegmentedControl label="Jenis notifikasi" size="sm" layout="fill" value={tab} onChange={(v) => setTab(v as Tab)}>
            {TABS.map((t) => <SegmentedControlItem key={t.value} value={t.value} label={t.label} />)}
          </SegmentedControl>
        )}
      </div>
      {!phone && allLink}
      <div {...stylex.props(s.scroll, phone && s.scrollSheet)}>
        {!rows.length && <p {...stylex.props(s.empty)}>Belum ada notifikasi di sini.</p>}
        {todo.length > 0 && (
          <>
            <h3 {...stylex.props(s.section)}>Perlu tindakan</h3>
            <ul {...stylex.props(s.list)}>{todo.map((n, i) => <ActionRow key={n.id} n={n} full={i === 0} onNavigate={onNavigate} />)}</ul>
          </>
        )}
        {past.length > 0 && (
          <>
            <h3 {...stylex.props(s.section)}>Sebelumnya</h3>
            <ul {...stylex.props(s.list)}>{past.map((n) => <PastRow key={n.id} n={n} onNavigate={onNavigate} />)}</ul>
          </>
        )}
      </div>
      {channels && (
        <div {...stylex.props(s.foot)}>
          {/* native: satu baris grup ala iOS (judul, ringkasan, chevron) yang membuka keterangan pengaturan di tempat */}
          <button type="button" aria-expanded={help} onClick={() => setHelp((v) => !v)} {...stylex.props(s.chanRow)}>
            <span {...stylex.props(s.text)}>
              <span {...stylex.props(s.title)}>Kanal & jam tenang</span>
              <span {...stylex.props(s.meta)}>
                {[`Telegram ${channels.telegram ? 'aktif' : 'belum diatur'}`, 'Email belum tersedia', channels.quiet ? `Tenang ${channels.quiet.split('-').map((h) => `${h.padStart(2, '0')}.00`).join('–')}` : 'Tanpa jam tenang'].join(' · ')}
              </span>
            </span>
            <ChevronRight aria-hidden="true" {...stylex.props(s.icon, s.chev, help && s.chevOpen)} />
          </button>
          {help && <p {...stylex.props(s.help)}>Kanal diatur admin server: NETMAP_TELEGRAM_TOKEN dan NETMAP_TELEGRAM_CHAT, jam tenang NETMAP_QUIET_HOURS (mis. 22-06).</p>}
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
    <span data-bell {...withClass(phone && 'nm-phone-ctl', stylex.props(s.bell))}>
      <span {...stylex.props(s.circle)}>
        <IconButton label={label} variant="ghost" size="md" icon={<Bell aria-hidden="true" {...stylex.props(s.bellIcon)} />} onClick={phone ? () => setOpen(true) : undefined} />
      </span>
      {unread > 0 && <span aria-hidden="true" {...stylex.props(s.badge)}>{unread > 99 ? '99+' : unread}</span>}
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

const s = stylex.create({
  bellIcon: { width: '1.25rem', height: '1.25rem' },
  bell: { position: 'relative', display: 'inline-flex' },
  // Lingkaran 32 px (44 px di layar sentuh), sama dengan tombol tema dan avatar
  circle: { display: 'inline-flex', borderRadius: r.pill, overflow: 'hidden' },
  // Kapsul ala iOS berpangkal di pojok kanan atas glif dan tumbuh ke kanan (99+ tidak menutupi lonceng); cincin warna bilah = efek terpotong dari glif
  badge: {
    position: 'absolute', top: { default: 2, [bp.coarse]: 6, [bp.maxLg]: 6 }, left: 'calc(50% + 1px)', minWidth: 16, height: 16, boxSizing: 'border-box', paddingInline: 4, borderRadius: r.pill, fontSize: 'var(--text-micro)', lineHeight: '16px', textAlign: 'center',
    fontWeight: 'var(--font-weight-title)', fontVariantNumeric: 'tabular-nums', pointerEvents: 'none', backgroundColor: 'var(--color-error-fill)', color: 'var(--color-on-fill)',
    boxShadow: '0 0 0 2px var(--bar-bg, var(--color-bg))',
  },
  panel: { display: 'flex', flexDirection: 'column', minHeight: 0 },
  sheet: { height: '100%' },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-3'], paddingBlock: spacingVars['--spacing-1'] },
  h: { margin: 0, fontSize: 'var(--text-title)', lineHeight: 'var(--text-title--line-height)', fontWeight: 'var(--font-weight-title)', color: colorVars['--color-text-primary'], outlineStyle: 'none' },
  tabs: { paddingInline: spacingVars['--spacing-3'], paddingBottom: spacingVars['--spacing-2'] },
  allAlarms: {
    display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'], minHeight: 44, paddingInline: spacingVars['--spacing-3'], textDecoration: 'none',
    borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border'], color: colorVars['--color-accent'], fontWeight: 'var(--font-weight-title)', cursor: 'pointer',
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-background-muted'] },
    outlineColor: colorVars['--color-accent'], outlineOffset: -2,
  },
  allPhone: { minHeight: 48, paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.5rem)', fontSize: 'var(--text-body-lg)', lineHeight: 'var(--text-body-lg--line-height)', backgroundColor: colorVars['--color-background-surface'] },
  allText: { flex: 1, minWidth: 0, overflowWrap: 'anywhere' },
  allIcon: { marginTop: 0, color: 'inherit' },
  scroll: { overflowY: 'auto', maxHeight: 'min(440px, 60dvh)', borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border'] },
  scrollSheet: { flex: 1, minHeight: 0, maxHeight: 'none' },
  section: { margin: 0, paddingInline: spacingVars['--spacing-3'], paddingTop: spacingVars['--spacing-2'], paddingBottom: spacingVars['--spacing-1'], fontSize: 'var(--text-caption)', fontWeight: 'var(--font-weight-title)', color: colorVars['--color-text-secondary'] },
  list: { margin: 0, padding: 0, listStyle: 'none' },
  empty: { margin: 0, padding: spacingVars['--spacing-6'], textAlign: 'center', color: colorVars['--color-text-secondary'] },
  action: { display: 'flex', gap: spacingVars['--spacing-2'], paddingBlock: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-3'] },
  chanRow: {
    display: 'flex', alignItems: 'center', width: '100%', minHeight: { default: 44, [bp.maxLg]: 48 }, gap: spacingVars['--spacing-2'], paddingBlock: spacingVars['--spacing-2'], paddingInline: 0,
    borderWidth: 0, backgroundColor: 'transparent', textAlign: 'left', cursor: 'pointer', font: 'inherit', borderRadius: r.ctl,
    outlineColor: colorVars['--color-accent'], outlineOffset: -2,
  },
  chev: { marginTop: 0, transitionProperty: 'transform', transitionDuration: '200ms', transitionTimingFunction: 'ease-out' },
  chevOpen: { transform: 'rotate(90deg)' },
  past: {
    display: 'flex', width: '100%', gap: spacingVars['--spacing-2'], paddingBlock: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-3'],
    borderWidth: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit', borderRadius: r.ctl, minHeight: { default: null, [bp.maxLg]: 48 },
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-background-muted'] },
    outlineColor: colorVars['--color-accent'], outlineOffset: -2,
  },
  icon: { width: 16, height: 16, flexShrink: 0, marginTop: 2, color: colorVars['--color-text-secondary'] },
  down: { color: 'var(--color-error)' },
  up: { color: 'var(--color-success)' },
  text: { display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 },
  line: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: spacingVars['--spacing-2'] },
  title: { minWidth: 0, color: colorVars['--color-text-primary'], overflowWrap: 'anywhere' },
  unread: { fontWeight: 'var(--font-weight-title)' },
  dot: { display: 'inline-block', width: 6, height: 6, marginLeft: 6, borderRadius: 999, verticalAlign: 'middle', backgroundColor: colorVars['--color-accent'] },
  time: { flexShrink: 0, fontSize: 'var(--text-caption)', color: colorVars['--color-text-secondary'] },
  meta: { fontSize: 'var(--text-caption)', color: colorVars['--color-text-secondary'], overflowWrap: 'anywhere' },
  buttons: { display: 'flex', flexWrap: 'wrap', gap: spacingVars['--spacing-2'], marginTop: spacingVars['--spacing-1'] },
  foot: { borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border'], paddingInline: spacingVars['--spacing-3'], paddingBlock: spacingVars['--spacing-1'] },
  channels: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: spacingVars['--spacing-3'], fontSize: 'var(--text-caption)', color: colorVars['--color-text-secondary'] },
  help: { margin: 0, paddingBottom: spacingVars['--spacing-2'], fontSize: 'var(--text-caption)', color: colorVars['--color-text-secondary'], overflowWrap: 'anywhere' },
})
