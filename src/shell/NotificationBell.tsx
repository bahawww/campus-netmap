// Notifikasi F: lonceng di topbar. Desktop popover, ponsel bottom sheet. Alarm kritis juga jadi toast yang menetap sampai ditangani.
import { useMapStore } from '../store'
import { useEffect, useRef, useState } from 'react'
import { BottomSheet } from '@astryxdesign/core/BottomSheet'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Popover } from '@astryxdesign/core/Popover'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Timestamp } from '@astryxdesign/core/Timestamp'
import { colorVars, radiusVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { alarmAction, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { AtSign, Bell, CheckCircle2, TriangleAlert, Wrench } from '../icons'
import { markRead, needsAction, snooze, startNotifications, useNotifications, type Notif } from '../notifications'
import { navigate, useRoute } from '../router'
import { useEditRail } from './editRail'
import { useToastStore } from '../toast'
import { usePhone } from './phone'

const canAck = () => { const r = useMe.getState().role; return r === 'editor' || r === 'admin' }
const openMap = (n: Notif) => navigate(n.device ? `/digital-twin?node=${encodeURIComponent(n.device)}` : '/alarm')
const meta = (n: Notif) => [n.affected ? `${n.affected} perangkat ikut terputus` : n.body, n.where].filter(Boolean).join(' · ')


// Toast menetap untuk alarm kritis. Ditutup otomatis begitu alarmnya ditangani, pulih, atau ditunda; yang ditutup manual tidak muncul lagi.
function useCriticalToasts(items: Notif[], panelOpen: boolean) {
  const active = useAlarms((s) => s.active)
  const role = useMe((s) => s.role)
  const shown = useRef(new Map<number, number>())
  const phone = usePhone()
  const max = phone ? 1 : 2 // ponsel: satu saja, sisanya tetap ada di lonceng
  const onMap = useRoute((st) => st.path === '/digital-twin')
  const editing = useEditRail((st) => st.on)
  // Toast ditahan (muncul lagi sesudahnya) bila menutupi kerja: lembar notifikasi terbuka, mengedit peta, atau peta di ponsel
  // (tombol panel ada di bawah layar; perangkat mati sudah merah di peta dan lonceng tetap menghitung)
  const topo = useMapStore((st) => st.view === 'topologi') // panel detail dan tombol zoom ada di kanan bawah
  const covered = editing || (onMap && topo) || (phone && (panelOpen || onMap))
  useEffect(() => {
    if (!role) return
    if (covered) {
      const live = new Set(useToastStore.getState().items.map((t) => t.id))
      // yang sudah ditutup manual tetap tercatat, jadi tidak muncul lagi
      for (const [id, toastId] of shown.current) if (live.has(toastId)) { useToastStore.getState().dismiss(toastId); shown.current.delete(id) }
      return
    }
    const critical = items.filter((n) => n.critical && needsAction(n, active))
    const keep = new Set(critical.map((n) => n.id))
    const top = new Set(critical.slice(0, max).map((n) => n.id))
    const live = new Set(useToastStore.getState().items.map((t) => t.id))
    for (const [id, toastId] of shown.current) {
      // sudah tidak perlu tindakan, atau tergeser alarm lebih baru (yang ditutup manual tetap tercatat)
      if (keep.has(id) && (top.has(id) || !live.has(toastId))) continue
      useToastStore.getState().dismiss(toastId); shown.current.delete(id)
    }
    for (const n of critical.slice(0, max).reverse()) {
      if (shown.current.has(n.id)) continue
      const actions = [
        ...(canAck() && n.alarm_id !== null ? [{ label: 'Akui', onClick: () => { alarmAction(n.alarm_id!, 'ack'); markRead([n.id]) } }] : []),
        { label: 'Buka di peta', onClick: () => { markRead([n.id]); openMap(n) } },
        { label: 'Tunda', onClick: () => snooze(n.id) },
      ]
      shown.current.set(n.id, useToastStore.getState().push('error', meta(n) ? `${n.title} · ${meta(n)}` : n.title, { durationMs: 0, actions }))
    }
  }, [items, active, role, max, covered])
}

type Tab = 'semua' | 'alarm' | 'mention' | 'system'
const TABS: { value: Tab; label: string }[] = [{ value: 'semua', label: 'Semua' }, { value: 'alarm', label: 'Alarm' }, { value: 'mention', label: 'Disebut' }, { value: 'system', label: 'Sistem' }]
const inTab = (n: Notif, t: Tab) => t === 'semua' || n.kind === t

function ActionRow({ n, onNavigate }: { n: Notif; onNavigate: () => void }) {
  return (
    <li {...stylex.props(s.action)}>
      <TriangleAlert aria-hidden="true" {...stylex.props(s.icon, s.down)} />
      <div {...stylex.props(s.text)}>
        <div {...stylex.props(s.line)}>
          <span {...stylex.props(s.title, !n.read && s.unread)}>{n.title}</span>
          <span {...stylex.props(s.time)}><Timestamp value={n.t / 1000} format="relative" isLive /></span>
        </div>
        {meta(n) && <span {...stylex.props(s.meta)}>{meta(n)}</span>}
        <div {...stylex.props(s.buttons)}>
          {canAck() && n.alarm_id !== null && <Button size="sm" variant="primary" label="Akui" onClick={() => { alarmAction(n.alarm_id!, 'ack'); markRead([n.id]) }} />}
          <Button size="sm" variant="secondary" label="Buka di peta" onClick={() => { markRead([n.id]); onNavigate(); openMap(n) }} />
          <Button size="sm" variant="ghost" label="Tunda 1 jam" onClick={() => snooze(n.id)} />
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
            <span {...stylex.props(s.title, !n.read && s.unread)}>{n.title}{!n.read && <span {...stylex.props(s.dot)} />}</span>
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
  const rows = items.filter((n) => inTab(n, tab))
  const todo = rows.filter((n) => needsAction(n, active))
  const past = rows.filter((n) => !needsAction(n, active))
  return (
    <div {...stylex.props(s.panel, phone && s.sheet)}>
      <div {...stylex.props(s.head)}>
        <h2 {...stylex.props(s.h)}>Notifikasi</h2>
        <Button size="sm" variant="ghost" label="Tandai semua dibaca" isDisabled={!items.some((n) => !n.read)} onClick={() => markRead('all')} />
      </div>
      <div {...stylex.props(s.tabs)}>
        <SegmentedControl label="Jenis notifikasi" size="sm" layout={phone ? 'hug' : 'fill'} value={tab} onChange={(v) => setTab(v as Tab)}>
          {TABS.map((t) => {
            const n = items.filter((x) => inTab(x, t.value)).length
            return <SegmentedControlItem key={t.value} value={t.value} label={n ? `${t.label} ${n}` : t.label} />
          })}
        </SegmentedControl>
      </div>
      <div {...stylex.props(s.scroll, phone && s.scrollSheet)}>
        {!rows.length && <p {...stylex.props(s.empty)}>Belum ada notifikasi di sini.</p>}
        {todo.length > 0 && (
          <>
            <h3 {...stylex.props(s.section)}>Perlu tindakan</h3>
            <ul {...stylex.props(s.list)}>{todo.map((n) => <ActionRow key={n.id} n={n} onNavigate={onNavigate} />)}</ul>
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
          <div {...stylex.props(s.channels)}>
            <span>Telegram: {channels.telegram ? 'aktif' : 'belum diatur'}</span>
            <span>Email: belum tersedia</span>
            <span>{channels.quiet ? `Tenang ${channels.quiet.split('-').map((h) => `${h.padStart(2, '0')}.00`).join('–')}` : 'Tanpa jam tenang'}</span>
            <Button size="sm" variant="ghost" label="Atur" aria-expanded={help} onClick={() => setHelp((v) => !v)} />
          </div>
          {help && <p {...stylex.props(s.help)}>Kanal diatur admin server: NETMAP_TELEGRAM_TOKEN dan NETMAP_TELEGRAM_CHAT, jam tenang NETMAP_QUIET_HOURS (mis. 22-06).</p>}
        </div>
      )}
    </div>
  )
}

export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const phone = usePhone()
  const items = useNotifications((st) => st.items)
  const unread = items.filter((n) => !n.read).length
  useEffect(() => startNotifications(), [])
  useCriticalToasts(items, open)
  const label = unread ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'
  const trigger = (
    <span {...stylex.props(s.bell)}>
      <IconButton label={label} variant="ghost" size="md" icon={<Bell aria-hidden="true" {...stylex.props(s.bellIcon)} />} onClick={phone ? () => setOpen(true) : undefined} />
      {unread > 0 && <span aria-hidden="true" {...stylex.props(s.badge)}>{unread > 9 ? '9+' : unread}</span>}
    </span>
  )
  if (phone) {
    return (
      <>
        {trigger}
        {open && (
          <BottomSheet isOpen onOpenChange={setOpen} label="Notifikasi" height="80dvh">
            <Panel phone onNavigate={() => setOpen(false)} />
          </BottomSheet>
        )}
      </>
    )
  }
  return (
    <Popover label="Notifikasi" placement="below" alignment="end" width={400} isOpen={open} onOpenChange={setOpen} hasCloseButton={false}
      content={open && <Panel phone={false} onNavigate={() => setOpen(false)} />}>
      {trigger}
    </Popover>
  )
}

const s = stylex.create({
  bellIcon: { width: '1rem', height: '1rem' },
  bell: { position: 'relative', display: 'inline-flex' },
  badge: {
    position: 'absolute', top: 1, right: 0, minWidth: 16, paddingInline: 4, borderRadius: 999, fontSize: 10, lineHeight: '16px', textAlign: 'center',
    fontWeight: 600, fontVariantNumeric: 'tabular-nums', pointerEvents: 'none', backgroundColor: 'var(--color-error-fill)', color: 'var(--color-on-fill)',
  },
  panel: { display: 'flex', flexDirection: 'column', minHeight: 0 },
  sheet: { height: '100%' },
  head: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-3'], paddingBlock: spacingVars['--spacing-1'] },
  h: { margin: 0, fontSize: 15, fontWeight: 600, color: colorVars['--color-text-primary'] },
  tabs: { paddingInline: spacingVars['--spacing-3'], paddingBottom: spacingVars['--spacing-2'] },
  scroll: { overflowY: 'auto', maxHeight: 'min(440px, 60dvh)', borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border'] },
  scrollSheet: { flex: 1, minHeight: 0, maxHeight: 'none' },
  section: { margin: 0, paddingInline: spacingVars['--spacing-3'], paddingTop: spacingVars['--spacing-2'], paddingBottom: spacingVars['--spacing-1'], fontSize: 12, fontWeight: 600, color: colorVars['--color-text-secondary'] },
  list: { margin: 0, padding: 0, listStyle: 'none' },
  empty: { margin: 0, padding: spacingVars['--spacing-6'], textAlign: 'center', color: colorVars['--color-text-secondary'] },
  action: {
    display: 'flex', gap: spacingVars['--spacing-2'], paddingBlock: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-3'],
    borderLeftWidth: 3, borderLeftStyle: 'solid', borderLeftColor: 'var(--color-error)',
  },
  past: {
    display: 'flex', width: '100%', gap: spacingVars['--spacing-2'], paddingBlock: spacingVars['--spacing-2'], paddingInline: spacingVars['--spacing-3'],
    borderWidth: 0, textAlign: 'left', cursor: 'pointer', font: 'inherit', borderRadius: radiusVars['--radius-inner'],
    backgroundColor: { default: 'transparent', ':hover': colorVars['--color-background-muted'] },
    outlineColor: colorVars['--color-accent'], outlineOffset: -2,
  },
  icon: { width: 16, height: 16, flexShrink: 0, marginTop: 2, color: colorVars['--color-text-secondary'] },
  down: { color: 'var(--color-error)' },
  up: { color: 'var(--color-success)' },
  text: { display: 'flex', flexDirection: 'column', gap: 2, flex: 1, minWidth: 0 },
  line: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: spacingVars['--spacing-2'] },
  title: { minWidth: 0, color: colorVars['--color-text-primary'], overflowWrap: 'anywhere' },
  unread: { fontWeight: 600 },
  dot: { display: 'inline-block', width: 6, height: 6, marginLeft: 6, borderRadius: 999, verticalAlign: 'middle', backgroundColor: colorVars['--color-accent'] },
  time: { flexShrink: 0, fontSize: 12, color: colorVars['--color-text-secondary'] },
  meta: { fontSize: 12, color: colorVars['--color-text-secondary'], overflowWrap: 'anywhere' },
  buttons: { display: 'flex', flexWrap: 'wrap', gap: spacingVars['--spacing-1'], marginTop: spacingVars['--spacing-1'] },
  foot: { borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border'], paddingInline: spacingVars['--spacing-3'], paddingBlock: spacingVars['--spacing-1'] },
  channels: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: spacingVars['--spacing-3'], fontSize: 12, color: colorVars['--color-text-secondary'] },
  help: { margin: 0, paddingBottom: spacingVars['--spacing-2'], fontSize: 12, color: colorVars['--color-text-secondary'], overflowWrap: 'anywhere' },
})
