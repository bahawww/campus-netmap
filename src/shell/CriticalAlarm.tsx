// Alarm kritis (token B, mockup 18 Des): toast yang menetap sampai alarm diakui, ditunda, atau ditutup. Desktop pojok kanan
// bawah (400), ponsel selebar layar tepat di atas navbar bawah. Isi: tingkat + jam, judul utuh (membungkus, tanpa elipsis),
// meta, aksi Akui / Buka di peta / Tunda 1 jam, kaki kanal. Tidak merebut fokus; alarm teratas baru diumumkan ke pembaca layar.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Button, IconButton } from '../ui'
import { cn } from '../ui/cn'
import { alarmAction, useAlarms } from '../alarms'
import { useMe } from '../collab'
import { Check, MapPin, TriangleAlert, X } from '../icons'
import { markRead, needsAction, notifTitle, snooze, useNotifications } from '../notifications'
import { useEditRail } from './editRail'
import { canAck, meta, openMap, toastTime, useNow } from './notifUtil'
import { usePhone } from './phone'

const noop = () => () => {}
const yes = () => true
const no = () => false

export function CriticalAlarm() {
  const items = useNotifications((st) => st.items)
  const channels = useNotifications((st) => st.channels)
  const active = useAlarms((st) => st.active)
  const role = useMe((st) => st.role)
  const editing = useEditRail((st) => st.on)
  const phone = usePhone()
  const now = useNow()
  const [said, setSaid] = useState('')
  // Toast yang ditutup (X) tetap tertutup untuk alarm itu; alarm kritis teratas yang baru memunculkannya lagi
  const [dismissed, setDismissed] = useState<number | null>(null)
  const seen = useRef<number | null>(null)
  // Portal hanya di klien: snapshot server false, jadi HTML hidrasi sama dengan server
  const mounted = useSyncExternalStore(noop, yes, no)

  const list = role ? items.filter((n) => n.critical && needsAction(n, active)) : []
  const top = list[0]

  // Alarm teratas baru: diumumkan sekali ke pembaca layar (toast sendiri tidak merebut fokus)
  useEffect(() => {
    if (!top || top.id === seen.current) return
    seen.current = top.id
    setSaid(`Alarm kritis: ${notifTitle(top)}`)
  }, [top])
  // Alarm terakhir selesai (Akui/Tunda): toast hilang; fokus yang jatuh ke <body> pindah ke lonceng, tetangga yang stabil
  // Hanya saat transisi ada → tidak ada: saat muat awal top juga kosong, dan memindah fokus ke lonceng di sana
  // membuka tooltip "Notifikasi" di atas judul halaman (Radix Tooltip terbuka pada fokus).
  const hadTop = useRef(false)
  useEffect(() => {
    if (top) { hadTop.current = true; return }
    if (!hadTop.current) return
    hadTop.current = false
    requestAnimationFrame(() => {
      if (document.activeElement && document.activeElement !== document.body) return
      document.querySelector<HTMLElement>('[data-bell] button')?.focus()
    })
  }, [top])

  const status = <span role="status" className="sr-only">{said}</span>
  if (!top || editing || !mounted || top.id === dismissed) return status
  const n = list.length
  const kicker = n > 1 ? `${n} alarm kritis` : 'Kritis'
  const others = list.slice(1, 3).map(notifTitle).join(', ') + (n > 3 ? `, dan ${n - 3} lainnya` : '')
  const sub = meta(top)

  return (
    <>
      {status}
      {createPortal(
        <section
          data-critical
          aria-label={`Alarm kritis: ${notifTitle(top)}`}
          className={cn('fixed z-toast overflow-hidden rounded-tile border border-error/40 bg-surface text-fg shadow-2 enter',
            phone ? 'inset-x-4 bottom-20 short:bottom-18' : 'right-6 bottom-6 w-100')}
          style={phone ? { marginBottom: 'env(safe-area-inset-bottom)' } : undefined}
        >
          <div className="flex gap-3 py-4 pr-3 pl-4">
            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-error-fill text-on-error"><TriangleAlert className="size-4" /></span>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-baseline gap-2 text-hint">
                <span className="font-title text-error">{kicker}</span>
                <span className="text-text-tertiary tabular-nums slashed-zero">{toastTime(top.t, now)}</span>
              </div>
              <div className="mt-1 text-body font-title wrap-anywhere">{notifTitle(top)}</div>
              {sub && <div className="text-caption wrap-anywhere text-muted tabular-nums">{sub}</div>}
              {n > 1 && <div className="text-caption wrap-anywhere text-muted tabular-nums">Juga: {others}</div>}
              <div className="mt-3 flex flex-wrap gap-2">
                {canAck() && top.alarm_id !== null && <Button size="sm" variant="primary" label="Akui" icon={<Check aria-hidden="true" className="size-4" />} onClick={() => { alarmAction(top.alarm_id!, 'ack'); markRead([top.id]) }} />}
                <Button size="sm" variant="secondary" label="Buka di peta" icon={<MapPin aria-hidden="true" className="size-4" />} onClick={() => { markRead([top.id]); setDismissed(top.id); openMap(top) }} />
                <Button size="sm" variant="ghost" label="Tunda 1 jam" onClick={() => snooze(top.id)} />
              </div>
            </div>
            <span className="-mt-1 shrink-0"><IconButton size="sm" variant="ghost" label="Tutup" icon={<X aria-hidden="true" className="size-4" />} onClick={() => setDismissed(top.id)} /></span>
          </div>
          {(channels?.telegram || !phone) && (
            <div className="flex items-center justify-between gap-4 border-t border-hairline px-4 py-2 text-hint text-text-tertiary">
              <span>{channels?.telegram ? 'Terkirim juga ke Telegram' : ''}</span>
              {!phone && <span>Tampil sampai diakui</span>}
            </div>
          )}
        </section>,
        document.body,
      )}
    </>
  )
}
