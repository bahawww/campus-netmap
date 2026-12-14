// Kartu alarm kritis: satu kartu ringkas di alur halaman (desktop di baris atas konten, ponsel tepat di atas navbar bawah), jadi
// tidak pernah menutupi isi. Banyak alarm kritis dirangkum jadi satu kartu; sesudah 8 detik menciut jadi pil yang bisa diketuk lagi.
import { useEffect, useRef, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import * as stylex from '@stylexjs/stylex'
import { alarmAction, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { ChevronDown, ChevronUp, TriangleAlert, X } from '../icons'
import { markRead, needsAction, snooze, useNotifications } from '../notifications'
import { useRoute } from '../router'
import { useMapStore } from '../store'
import { bp, c, r } from '../styles/app.stylex'
import { u, withClass } from '../styles/ui'
import { useEditRail } from './editRail'
import { canAck, meta, openMap } from './NotificationBell'
import { usePhone } from './phone'
import { mat } from './shell.stylex'

const COLLAPSE_MS = 8000
// Ditutup manual (X): tidak muncul lagi selama sesi, sama dengan toast lama
const dismissed = new Set<number>()

export function CriticalAlarm() {
  const items = useNotifications((st) => st.items)
  const active = useAlarms((st) => st.active)
  const role = useMe((st) => st.role)
  const phone = usePhone()
  const onMap = useRoute((st) => st.path === '/digital-twin')
  const editing = useEditRail((st) => st.on)
  const topo = useMapStore((st) => st.view === 'topologi')
  const [, bump] = useState(0)
  const [open, setOpen] = useState(true)
  const [hold, setHold] = useState(false)
  const [said, setSaid] = useState('')
  const seen = useRef<number | null>(null)

  const list = role ? items.filter((n) => n.critical && !dismissed.has(n.id) && needsAction(n, active)) : []
  const top = list[0]
  // Ditahan saat menutupi kerja: mengedit, tampilan topologi, atau peta di ponsel (perangkat mati sudah merah di peta, lonceng tetap menghitung)
  const covered = editing || (onMap && topo) || (phone && onMap)

  // Alarm teratas baru: kartu terbuka lagi dan diumumkan sekali ke pembaca layar
  useEffect(() => {
    if (!top || top.id === seen.current) return
    seen.current = top.id
    setOpen(true)
    setSaid(`Alarm kritis: ${top.title}`)
  }, [top])
  useEffect(() => {
    if (!open || hold || !top) return
    const id = window.setTimeout(() => setOpen(false), COLLAPSE_MS)
    return () => window.clearTimeout(id)
  }, [open, hold, top])

  if (!top || covered) return <span role="status" {...stylex.props(u.srOnly)}>{said}</span>
  const more = list.length - 1
  const heading = more ? `${list.length} alarm kritis` : 'Alarm kritis'
  const size = phone ? 'lg' : 'sm'
  const others = list.slice(1, 3).map((n) => n.title).join(', ') + (list.length > 3 ? `, dan ${list.length - 3} lainnya` : '')

  return (
    // data-pill: baris atas desktop (tokens.css) tetap tampil walau halaman tanpa aksi
    <div data-pill {...stylex.props(s.wrap, phone ? s.wrapPhone : open ? s.wrapOpen : s.wrapPill)}>
      <span role="status" {...stylex.props(u.srOnly)}>{said}</span>
      {open ? (
        <section
          data-sticky
          aria-label={heading}
          onPointerEnter={() => setHold(true)}
          onPointerLeave={() => setHold(false)}
          onFocus={() => setHold(true)}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setHold(false) }}
          {...withClass('nm-material', stylex.props(s.card, u.fadeIn))}
        >
          {!phone && <span aria-hidden="true" {...stylex.props(s.tile)}><TriangleAlert {...stylex.props(s.tileIcon)} /></span>}
          <div {...stylex.props(s.body)}>
            <span {...stylex.props(s.eyebrow)}>{phone && <TriangleAlert aria-hidden="true" {...stylex.props(s.i14)} />}{heading}</span>
            <span {...stylex.props(s.title)}>{top.title}</span>
            {meta(top) && <span {...stylex.props(s.meta)}>{meta(top)}</span>}
            {more > 0 && !phone && <span {...stylex.props(s.meta)}>Juga: {others}</span>}
          </div>
          <div {...stylex.props(s.actions, phone ? s.actionsPhone : s.actionsSide)}>
            {canAck() && top.alarm_id !== null && <Button size={size} variant="primary" label="Akui" onClick={() => { alarmAction(top.alarm_id!, 'ack'); markRead([top.id]) }} />}
            <Button size={size} variant="secondary" label="Buka di peta" onClick={() => { markRead([top.id]); setOpen(false); openMap(top) }} />
            <Button size={size} variant="ghost" label="Tunda 1 jam" onClick={() => snooze(top.id)} />
          </div>
          <div {...stylex.props(s.tools)}>
            <IconButton label="Ciutkan" variant="ghost" size={phone ? 'lg' : 'sm'} icon={<ChevronDown aria-hidden="true" {...stylex.props(s.i16)} />} onClick={() => setOpen(false)} />
            <IconButton label="Tutup alarm kritis" variant="ghost" size={phone ? 'lg' : 'sm'} icon={<X aria-hidden="true" {...stylex.props(s.i16)} />} onClick={() => { for (const n of list) dismissed.add(n.id); bump((v) => v + 1) }} />
          </div>
        </section>
      ) : (
        <button
          // native: pil ringkas yang membuka kartu lagi
          type="button"
          data-sticky
          aria-expanded={false}
          aria-label={`${heading}: ${top.title}. Ketuk untuk membuka`}
          onClick={() => setOpen(true)}
          {...withClass('nm-material', stylex.props(s.pill, s.ring, u.fadeIn))}
        >
          <span aria-hidden="true" {...stylex.props(s.dot)} />
          <span {...stylex.props(s.pillStrong)}>{heading}</span>
          <ChevronUp aria-hidden="true" {...stylex.props(s.i16, s.pillChev)} />
        </button>
      )}
    </div>
  )
}

const ring = { outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent }, outlineOffset: { default: null, ':focus-visible': 2 } } as const

const s = stylex.create({
  ring,
  // Desktop: diletakkan di baris atas konten; kartu terbuka mengambil baris sendiri di tengah, pil duduk di celah tengah baris
  wrap: { display: 'flex', justifyContent: 'center', minWidth: 0 },
  wrapOpen: { order: 1, flexBasis: '100%', paddingBottom: '0.5rem' },
  wrapPill: { flex: 1 },
  // Ponsel: di alur normal tepat di atas navbar bawah, jadi isi halaman berakhir di atasnya
  wrapPhone: { flex: 'none', paddingInline: '0.75rem', paddingBlock: '0.5rem', backgroundColor: mat.page, borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: mat.hairline },
  card: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: '0.75rem',
    width: '100%',
    maxWidth: '48rem',
    boxSizing: 'border-box',
    padding: '0.75rem',
    paddingLeft: '0.875rem',
    borderRadius: mat.radiusCard,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: mat.hairline,
    backgroundColor: mat.card,
    boxShadow: 'var(--shadow-2)',
    color: c.fg,
  },
  tile: { display: 'grid', placeItems: 'center', flexShrink: 0, width: '2rem', height: '2rem', borderRadius: r.pill, backgroundColor: c.surfaceError, color: c.error },
  tileIcon: { width: '1rem', height: '1rem' },
  body: { display: 'flex', flexDirection: 'column', gap: '0.125rem', flex: 1, minWidth: { default: '14rem', [bp.maxLg]: 0 } },
  eyebrow: { display: 'flex', alignItems: 'center', gap: '0.375rem', fontSize: 13, lineHeight: '18px', fontWeight: 600, color: c.error },
  i14: { width: 14, height: 14, flexShrink: 0 },
  title: { fontSize: 15, lineHeight: '20px', fontWeight: 600, letterSpacing: '-0.01em', overflowWrap: 'anywhere' },
  meta: { fontSize: 13, lineHeight: '18px', color: c.muted, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
  // Desktop: aksi di kanan teks, sejajar tengah; ponsel: baris penuh di bawah teks
  actionsSide: { alignSelf: 'center' },
  actionsPhone: { order: 1, flexBasis: '100%' },
  tools: { display: 'flex', flexShrink: 0, gap: '0.125rem', marginTop: '-0.25rem' },
  i16: { width: '1rem', height: '1rem', flexShrink: 0 },
  pill: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.5rem',
    minWidth: 0,
    maxWidth: '100%',
    height: { default: '2rem', [bp.coarse]: '2.75rem' },
    paddingInline: '0.875rem',
    borderRadius: r.pill,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: mat.hairline,
    backgroundColor: mat.card,
    boxShadow: mat.shadowSm,
    color: c.fg,
    fontSize: 13,
    cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
  },
  dot: { width: 8, height: 8, flexShrink: 0, borderRadius: r.pill, backgroundColor: c.error },
  pillStrong: { fontWeight: 600, whiteSpace: 'nowrap' },
  pillChev: { color: c.muted },
})

