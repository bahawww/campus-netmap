// Alarm kritis: kapsul status ringkas di bilah atas (titik merah + jumlah tabular, desktop juga "alarm kritis · judul"),
// jadi tidak pernah menggeser atau menutupi isi halaman. Ketuk membuka popover non-modal yang tertambat ke kapsul: pesan utuh
// (membungkus, tanpa elipsis) dan aksi Akui / Buka di peta / Tunda 1 jam. Sama di desktop dan ponsel.
import { useEffect, useRef, useState } from 'react'
import { Button, Popover } from '../ui'
import { alarmAction, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { TriangleAlert } from '../icons'
import { markRead, needsAction, notifTitle, snooze, useNotifications } from '../notifications'
import { useEditRail } from './editRail'
import { canAck, meta, openMap } from './NotificationBell'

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
  // Hanya saat transisi ada → tidak ada: saat muat awal top juga kosong, dan memindah fokus ke lonceng di sana
  // membuka tooltip "Notifikasi" di atas judul halaman (Radix Tooltip terbuka pada fokus).
  const hadTop = useRef(false)
  useEffect(() => {
    if (top) { hadTop.current = true; return }
    setOpen(false)
    if (!hadTop.current) return
    hadTop.current = false
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      document.querySelector<HTMLElement>('[data-bell] button')?.focus()
    })
  }, [top])

  const status = <span role="status" className="sr-only">{said}</span>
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
          <div data-sticky className="flex flex-col gap-1 p-2 text-fg">
            <div className="flex items-center gap-2 text-caption font-title text-error-fill"><TriangleAlert aria-hidden="true" className="size-4 shrink-0" />{heading}</div>
            <div ref={titleRef} tabIndex={-1} className="text-title font-title wrap-anywhere outline-none">{notifTitle(top)}</div>
            {meta(top) && <div className="text-caption wrap-anywhere text-muted tabular-nums">{meta(top)}</div>}
            {n > 1 && <div className="text-caption wrap-anywhere text-muted tabular-nums">Juga: {others}</div>}
            <div className="rule-t mt-2 flex flex-wrap gap-2 pt-3">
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
          style={{ WebkitTapHighlightColor: 'transparent' }}
          className="nm-hit box-border inline-flex h-8 coarse:min-h-11 max-lg:coarse:min-h-0 min-w-8 shrink-0 cursor-pointer items-center gap-2 rounded-pill border-0 bg-fill-tertiary px-3 text-caption font-title whitespace-nowrap text-fg transition-colors duration-base ease-out hover:bg-fg/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta max-lg:h-6 max-lg:min-w-6 max-lg:px-2 max-lg:text-micro"
        >
          <span aria-hidden="true" className="size-2 shrink-0 rounded-pill bg-error-fill" />
          <span className="tabular-nums text-error-fill">{n}</span>
          <span aria-hidden="true" className="-ms-1 hidden text-error-fill sm:inline">alarm kritis</span>
          <span aria-hidden="true" className="hidden font-body text-fg xl:inline"><span className="me-2 text-muted">·</span>{notifTitle(top)}</span>
        </button>
      </Popover>
    </>
  )
}
