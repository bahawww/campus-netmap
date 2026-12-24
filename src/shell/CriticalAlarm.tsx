// Alarm kritis: toast melayang 5 detik (menjeda timer saat kursor/fokus di dalam kartu) dan muncul lagi untuk alarm kritis baru.
// Desktop pojok kanan bawah (360); ponsel melayang di atas tepat di bawah header 52 tanpa menggeser isi halaman.
// Tidak merebut fokus; alarm teratas baru diumumkan ke pembaca layar.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { createPortal } from 'react-dom'
import { Button, IconButton } from '../ui'
import { cn } from '../ui/cn'
import { alarmAction, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { useDataStore } from '../dataStore'
import { Check, MapPin, TriangleAlert, X } from '../icons'
import { LEVEL_LABEL } from '../screens/alarmFormat'
import { markRead, needsAction, notifTitle, snooze, useNotifications } from '../notifications'
import { useEditRail } from './editRail'
import { NotifMeta } from './NotificationBell'
import { canAck, focusBell, openMap, toastTime, useNotifPage, useNow } from './notifUtil'
import { usePhone } from './phone'

// Toast desktop melayang di pojok kanan bawah: halaman peta penuh menggeser dok bawahnya ke kiri selama toast tampil
export const useCriticalFloat = create<{ on: boolean; h: number }>(() => ({ on: false, h: 0 }))

export const CRITICAL_AUTO_HIDE_MS = 5000

const noop = () => () => {}
const yes = () => true
const no = () => false

export function CriticalAlarm() {
  const items = useNotifications((st) => st.items)
  const quietNow = useNotifications((st) => (st.channels as (typeof st.channels & { quietNow?: boolean }) | null)?.quietNow === true)
  const active = useAlarms((st) => st.active)
  const role = useMe((st) => st.role)
  const editing = useEditRail((st) => st.on || st.phone)
  const notifPage = useNotifPage((st) => st.open)
  const phone = usePhone()
  const now = useNow()
  const [said, setSaid] = useState('')
  // Toast yang ditutup (X atau habis 5 detik) tetap tertutup untuk alarm-alarm itu; hanya alarm kritis baru yang memunculkannya lagi
  const [dismissed, setDismissed] = useState<Set<number>>(() => new Set())
  const dismiss = (id: number) => setDismissed((prev) => (prev.has(id) ? prev : new Set(prev).add(id)))
  const [paused, setPaused] = useState(false)
  const seen = useRef<number | null>(null)
  // Portal hanya di klien: snapshot server false, jadi HTML hidrasi sama dengan server
  const mounted = useSyncExternalStore(noop, yes, no)

  const list = role ? items.filter((n) => n.critical && needsAction(n, active)) : []
  const top = list[0]
  const ip = useDataStore((s) => (top?.device ? s.data?.devices.features.find((f) => f.properties.id === top.device)?.properties.ip : undefined))
  const shown = !!top && !editing && !notifPage && !quietNow && mounted && !dismissed.has(top.id)
  const floating = shown && !phone
  useEffect(() => { useCriticalFloat.setState({ on: floating }); return () => useCriticalFloat.setState({ on: false, h: 0 }) }, [floating])
  // Tinggi toast melayang: Shell memberi ruang gulir di bawah isi halaman dan peta menaikkan kontrol kamera setinggi ini
  const [floatEl, setFloatEl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!floatEl || !floating) return
    const put = () => useCriticalFloat.setState({ h: Math.round(floatEl.getBoundingClientRect().height) })
    put()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(put)
    ro.observe(floatEl)
    return () => ro.disconnect()
  }, [floatEl, floating])

  // Tutup otomatis setelah 5 detik; jeda saat kursor/fokus berada di dalam toast
  useEffect(() => {
    if (!shown || !top || paused) return
    const id = top.id
    const t = setTimeout(() => dismiss(id), CRITICAL_AUTO_HIDE_MS)
    return () => clearTimeout(t)
  }, [shown, top?.id, paused])

  // Reset jeda saat toast tidak lagi tampil
  useEffect(() => { if (!shown) setPaused(false) }, [shown])

  // Alarm teratas baru: diumumkan sekali ke pembaca layar (toast sendiri tidak merebut fokus)
  useEffect(() => {
    if (!top || top.id === seen.current) return
    seen.current = top.id
    setSaid(`Alarm kritis: ${notifTitle(top)}`)
  }, [top])
  // Fokus di dalam toast saat toast hilang jatuh ke <body>; pindahkan ke lonceng tanpa membuka tooltipnya
  const focusIn = useRef(false)
  useEffect(() => {
    if (shown || !focusIn.current) return
    focusIn.current = false
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      focusBell()
    })
  }, [shown])

  const status = <span role="status" className="sr-only">{said}</span>
  if (!shown) return status
  const n = list.length
  const others = list.slice(1, 3).map(notifTitle).join(', ') + (n > 3 ? `, dan ${n - 3} lainnya` : '')
  const hasMeta = !!(ip || top.where || top.affected || top.body)

  return (
    <>
      {status}
      {createPortal(
        <section
          ref={phone ? undefined : setFloatEl}
          data-critical
          aria-label={`Alarm kritis: ${notifTitle(top)}`}
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => { if (!focusIn.current) setPaused(false) }}
          onFocus={() => { focusIn.current = true; setPaused(true) }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) {
              focusIn.current = false
              setPaused(false)
            }
          }}
          className={cn(
            'fixed z-toast overflow-hidden rounded-card border border-line bg-surface text-fg shadow-popover enter',
            phone ? 'inset-x-3 top-14' : 'right-6 bottom-6 w-90',
          )}
          style={phone ? { marginTop: 'env(safe-area-inset-top)' } : undefined}
        >
          <div className="flex flex-col gap-3 p-4">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-status-danger-surface text-status-danger">
                <TriangleAlert className="size-4" />
              </span>
              <div className="flex min-w-0 flex-1 items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-body font-emphasis wrap-anywhere text-fg">{notifTitle(top)}</span>
                    <span className="shrink-0 text-caption text-fg-subtle tabular-nums slashed-zero">{toastTime(top.t, now)}</span>
                    {phone && n > 1 && <span className="shrink-0 text-caption text-fg-subtle tabular-nums" title={`Juga: ${others}`}>+{n - 1} lainnya</span>}
                  </div>
                  <div className="mt-1 text-caption wrap-anywhere text-fg-muted tabular-nums slashed-zero">
                    <span className="font-emphasis text-status-danger">{LEVEL_LABEL.kritis}</span>
                    {hasMeta && ', '}
                    <NotifMeta n={top} lead={ip} />
                  </div>
                  {!phone && n > 1 && <div className="mt-1 text-caption wrap-anywhere text-fg-subtle tabular-nums">Juga: {others}</div>}
                </div>
                <IconButton size="sm" variant="ghost" label="Tutup" icon={<X aria-hidden="true" className="size-4" />} className="-mt-1 -mr-2 shrink-0" onClick={() => dismiss(top.id)} />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canAck() && top.alarm_id !== null && (
                <Button size="sm" variant="primary" label="Confirm" icon={<Check aria-hidden="true" className="size-4" />} onClick={() => { alarmAction(top.alarm_id!, 'ack'); markRead([top.id]) }} />
              )}
              <Button size="sm" variant="secondary" label="Buka di peta" icon={<MapPin aria-hidden="true" className="size-4" />} onClick={() => { markRead([top.id]); dismiss(top.id); openMap(top) }} />
              <Button size="sm" variant="ghost" label="Deny" aria-label="Deny, tunda 1 jam" tooltip={phone ? undefined : 'Tunda 1 jam'} className="ml-auto" onClick={() => snooze(top.id)} />
            </div>
          </div>
        </section>,
        document.body,
      )}
    </>
  )
}
