// Alarm kritis: kapsul status ringkas di bilah atas (titik merah + jumlah tabular, desktop juga "alarm kritis · judul"),
// jadi tidak pernah menggeser atau menutupi isi halaman. Ketuk membuka popover non-modal yang tertambat ke kapsul: pesan utuh
// (membungkus, tanpa elipsis) dan aksi Akui / Buka di peta / Tunda 1 jam. Sama di desktop dan ponsel.
import { useEffect, useRef, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Popover } from '@astryxdesign/core/Popover'
import * as stylex from '@stylexjs/stylex'
import { alarmAction, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { TriangleAlert } from '../icons'
import { markRead, needsAction, notifTitle, snooze, useNotifications } from '../notifications'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t, u } from '../styles/ui'
import { useEditRail } from './editRail'
import { canAck, meta, openMap } from './NotificationBell'
import { mat } from './shell.stylex'

export function CriticalAlarm() {
  const items = useNotifications((st) => st.items)
  const active = useAlarms((st) => st.active)
  const role = useMe((st) => st.role)
  const editing = useEditRail((st) => st.on)
  const [open, setOpen] = useState(false)
  const [said, setSaid] = useState('')
  const seen = useRef<number | null>(null)
  // Fokus awal di judul alarm (sama dengan lonceng), bukan di Akui: satu Enter tidak boleh langsung mengakui alarm kritis
  const titleRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (open) requestAnimationFrame(() => titleRef.current?.focus()) }, [open])

  const list = role ? items.filter((n) => n.critical && needsAction(n, active)) : []
  const top = list[0]

  // Alarm teratas baru: diumumkan sekali ke pembaca layar (kapsul sendiri tidak merebut fokus)
  useEffect(() => {
    if (!top || top.id === seen.current) return
    seen.current = top.id
    setSaid(`Alarm kritis: ${top.title}`)
  }, [top])
  // Alarm terakhir selesai (Akui/Tunda): popover ikut tertutup; fokus yang jatuh ke <body> pindah ke lonceng, tetangga yang stabil
  useEffect(() => {
    if (top) return
    setOpen(false)
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      document.querySelector<HTMLElement>('[data-bell] button')?.focus()
    })
  }, [top])

  const status = <span role="status" {...stylex.props(u.srOnly)}>{said}</span>
  if (!top || editing) return status
  const n = list.length
  const heading = `${n} alarm kritis`
  const others = list.slice(1, 3).map(notifTitle).join(', ') + (n > 3 ? `, dan ${n - 3} lainnya` : '')
  const done = () => setOpen(false)

  return (
    <>
      {status}
      <Popover
        label={heading}
        placement="below"
        alignment="end"
        width="min(22.5rem, calc(100vw - 1.5rem))"
        isModal={false}
        isOpen={open}
        onOpenChange={setOpen}
        hasCloseButton={false}
        hasAutoFocus={false}
        content={open && (
          <div data-sticky {...stylex.props(s.panel)}>
            <div {...stylex.props(t.caption, fw.title, s.eyebrow)}><TriangleAlert aria-hidden="true" {...stylex.props(s.i16)} />{heading}</div>
            <div ref={titleRef} tabIndex={-1} {...stylex.props(t.title, fw.title, s.title, s.noRing)}>{notifTitle(top)}</div>
            {meta(top) && <div {...stylex.props(t.caption, s.meta)}>{meta(top)}</div>}
            {n > 1 && <div {...stylex.props(t.caption, s.meta)}>Juga: {others}</div>}
            <div {...stylex.props(s.actions)}>
              {canAck() && top.alarm_id !== null && <Button size="md" variant="secondary" label="Akui" onClick={() => { alarmAction(top.alarm_id!, 'ack'); markRead([top.id]) }} />}
              <Button size="md" variant="secondary" label="Buka di peta" onClick={() => { markRead([top.id]); done(); openMap(top) }} />
              <Button size="md" variant="secondary" label="Tunda 1 jam" onClick={() => snooze(top.id)} />
            </div>
          </div>
        )}
      >
        <button
          // native: kapsul status di bilah atas; Popover memasang aria-expanded dan penanganan klik
          type="button"
          data-critical
          aria-label={`${heading}: ${notifTitle(top)}. Buka rincian`}
          {...stylex.props(s.capsule, s.ring)}
        >
          <span aria-hidden="true" {...stylex.props(s.dot)} />
          <span {...stylex.props(s.count)}>{n}</span>
          <span aria-hidden="true" {...stylex.props(s.word)}>alarm kritis</span>
          <span aria-hidden="true" {...stylex.props(s.which)}><span {...stylex.props(s.sep)}>·</span>{notifTitle(top)}</span>
        </button>
      </Popover>
    </>
  )
}

const s = stylex.create({
  ring: { outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent }, outlineOffset: { default: null, ':focus-visible': 2 } },
  // Tinggi kontrol bilah atas (32, 44 di layar sentuh lewat token); isian netral (warna status bukan latar), hanya titik dan hitungan yang merah
  capsule: {
    position: 'relative',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.5rem',
    flexShrink: 0,
    // Selalu 32 (sejajar lonceng/avatar); di layar sentuh area ketuk diperluas ke 44 lewat ::after, bentuk tetap
    height: { default: '2rem', [bp.maxLg]: '1.5rem' },
    minWidth: { default: '2rem', [bp.maxLg]: '1.5rem' },
    boxSizing: 'border-box',
    paddingInline: { default: '0.75rem', [bp.maxLg]: '0.5rem' },
    borderWidth: 0,
    borderRadius: r.pill,
    backgroundColor: { default: 'var(--fill-tertiary)', ':hover': { default: null, [bp.hover]: 'color-mix(in oklab, var(--color-text-primary) 12%, transparent)' } },
    color: c.fg,
    fontSize: { default: 'var(--text-caption)', [bp.maxLg]: 'var(--text-micro)' },
    lineHeight: { default: 'var(--text-caption--line-height)', [bp.maxLg]: 'var(--text-micro--line-height)' },
    fontWeight: 'var(--font-weight-title)',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: motion.base,
    transitionTimingFunction: motion.ease,
    WebkitTapHighlightColor: 'transparent',
    '::after': { content: '""', position: 'absolute', insetInline: { default: 0, [bp.maxLg]: 'min(0px, calc((100% - 44px) / 2))' }, insetBlock: { default: 0, [bp.coarse]: '-0.375rem', [bp.maxLg]: 'min(0px, calc((100% - 44px) / 2))' } },
  },
  dot: { width: 8, height: 8, flexShrink: 0, borderRadius: r.pill, backgroundColor: c.error },
  count: { fontVariantNumeric: 'tabular-nums', color: c.error },
  // Teks utuh, bukan elipsis: kata "alarm kritis" mulai sm, judul alarm mulai xl (lebar bilah cukup)
  word: { display: { default: 'none', [bp.sm]: 'inline' }, marginInlineStart: '-0.25rem', color: c.error },
  which: { display: { default: 'none', [bp.xl]: 'inline' }, color: c.fg, fontWeight: 'var(--font-weight-body)' },
  sep: { marginInlineEnd: '0.5rem', color: c.muted },
  panel: { display: 'flex', flexDirection: 'column', gap: '0.25rem', padding: '0.5rem', color: c.fg },
  eyebrow: { display: 'flex', alignItems: 'center', gap: '0.5rem', color: c.error },
  i16: { width: 16, height: 16, flexShrink: 0 },
  title: { overflowWrap: 'anywhere' },
  noRing: { outlineStyle: 'none' },
  meta: { color: c.muted, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', paddingTop: '0.75rem', marginTop: '0.5rem', borderTopWidth: 'var(--rule-w)', borderTopStyle: 'solid', borderTopColor: mat.hairline },
})
