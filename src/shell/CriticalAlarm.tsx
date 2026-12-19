// Alarm kritis (token B, mockup notif-toast-light-1440 dan notif-toast-light-390): toast yang menetap sampai alarm diakui,
// ditunda, atau ditutup. Desktop pojok kanan bawah (400); ponsel di ATAS, tepat di bawah header 52, selebar layar dikurangi
// talang 12. Ponsel memakai slot di bawah header (Shell, useCriticalSlot): toast ikut alur dan isi halaman mulai di bawahnya,
// jadi tidak ada tombol yang tertutup (QA 868b9cb: toast melayang menutupi sub-menu, pemilih lantai, judul). Tanpa slot: melayang. Isi: lingkar merah 32, kicker "Kritis" + jam, judul,
// baris lokasi (IP · tempat · lingkar Terputus + dampak), Akui (tinta) + Buka di peta (garis) [+ Tunda di desktop], kaki
// kanal "Terkirim juga ke Telegram" bila kanal aktif dan "tampil sampai diakui" (desktop). Ponsel: Tunda 1 jam di kaki kanan.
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
import { markRead, needsAction, notifTitle, snooze, useNotifications } from '../notifications'
import { useEditRail } from './editRail'
import { NotifMeta } from './NotificationBell'
import { canAck, focusBell, openMap, toastTime, useNotifPage, useNow } from './notifUtil'
import { usePhone } from './phone'

// Slot toast ponsel di dalam banner (di bawah header 52); diisi Shell
export const useCriticalSlot = create<{ el: HTMLElement | null }>(() => ({ el: null }))
// Toast desktop melayang di pojok kanan bawah (400 + 24): halaman peta penuh menggeser dok bawahnya ke kiri selama toast tampil
export const useCriticalFloat = create<{ on: boolean; h: number }>(() => ({ on: false, h: 0 }))

const noop = () => () => {}
const yes = () => true
const no = () => false

export function CriticalAlarm() {
  const items = useNotifications((st) => st.items)
  const channels = useNotifications((st) => st.channels)
  const active = useAlarms((st) => st.active)
  const role = useMe((st) => st.role)
  const editing = useEditRail((st) => st.on)
  const notifPage = useNotifPage((st) => st.open)
  const phone = usePhone()
  const slot = useCriticalSlot((st) => st.el)
  const inFlow = phone && !!slot
  const now = useNow()
  const [said, setSaid] = useState('')
  // Toast yang ditutup (X) tetap tertutup untuk alarm itu; alarm kritis teratas yang baru memunculkannya lagi
  const [dismissed, setDismissed] = useState<number | null>(null)
  const seen = useRef<number | null>(null)
  // Portal hanya di klien: snapshot server false, jadi HTML hidrasi sama dengan server
  const mounted = useSyncExternalStore(noop, yes, no)

  const list = role ? items.filter((n) => n.critical && needsAction(n, active)) : []
  const top = list[0]
  // IP perangkat dari peta (mockup "10.0.1.10 · Lantai 1"); kosong bila perangkat tidak ada di data peta
  const ip = useDataStore((s) => (top?.device ? s.data?.devices.features.find((f) => f.properties.id === top.device)?.properties.ip : undefined))
  const shown = !!top && !editing && !(phone && notifPage) && mounted && top.id !== dismissed
  const floating = shown && !phone
  useEffect(() => { useCriticalFloat.setState({ on: floating }); return () => useCriticalFloat.setState({ on: false, h: 0 }) }, [floating])
  // Tinggi toast melayang: Shell memberi ruang gulir di bawah isi halaman dan peta menaikkan kontrol kamera setinggi ini,
  // supaya tidak ada tombol yang tetap tertutup (QA 23d57a7: zoom, Pusat ekspor, Nonaktifkan akun)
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

  // Alarm teratas baru: diumumkan sekali ke pembaca layar (toast sendiri tidak merebut fokus)
  useEffect(() => {
    if (!top || top.id === seen.current) return
    seen.current = top.id
    setSaid(`Alarm kritis: ${notifTitle(top)}`)
  }, [top])
  // Fokus di dalam toast saat toast hilang (Akui, Tunda, Tutup, atau alarm selesai di tempat lain) jatuh ke <body>;
  // pindahkan ke lonceng, tetangga yang stabil, tanpa membuka tooltipnya. Fokus yang tidak di toast tidak disentuh:
  // saat muat awal, atau saat alarm diakui orang lain, lonceng tidak mendapat fokus (tooltip "Notifikasi" tidak terbuka).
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
  const tunda = <Button size="sm" variant="ghost" label="Tunda" aria-label="Tunda 1 jam" tooltip="Tunda 1 jam" onClick={() => snooze(top.id)} />
  const telegram = !!channels?.telegram

  return (
    <>
      {status}
      {createPortal(
        <section
          ref={inFlow ? undefined : setFloatEl}
          data-critical
          aria-label={`Alarm kritis: ${notifTitle(top)}`}
          onFocus={() => { focusIn.current = true }}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) focusIn.current = false }}
          className={cn('overflow-hidden rounded-tile border border-error/40 bg-surface text-fg shadow-2 enter',
            inFlow ? 'relative mx-3 mt-1 mb-1' : phone ? 'fixed z-toast inset-x-3 top-14' : 'fixed z-toast right-6 bottom-6 w-100')}
          style={phone && !inFlow ? { marginTop: 'env(safe-area-inset-top)' } : undefined}
        >
          <div className="flex gap-3 py-4 pr-3 pl-4">
            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-error-fill text-on-error"><TriangleAlert className="size-4" /></span>
            <div className="flex min-w-0 flex-1 flex-col">
              <div className="flex items-baseline gap-2 text-hint">
                <span className="font-title text-error">Kritis</span>
                <span className="text-text-tertiary tabular-nums slashed-zero">{toastTime(top.t, now)}</span>
                {/* Ponsel: alarm kritis lain cukup sebagai hitungan di kicker (mockup 390 tanpa baris "Juga"; toast lebih pendek) */}
                {phone && n > 1 && <span className="text-text-tertiary tabular-nums" title={`Juga: ${others}`}>+{n - 1} lainnya</span>}
              </div>
              <div className="mt-1 text-body font-title wrap-anywhere">{notifTitle(top)}</div>
              <NotifMeta n={top} lead={ip} />
              {!phone && n > 1 && <div className="text-caption wrap-anywhere text-muted tabular-nums">Juga: {others}</div>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {canAck() && top.alarm_id !== null && <Button size="sm" variant="primary" label="Akui" icon={<Check aria-hidden="true" className="size-4" />} onClick={() => { alarmAction(top.alarm_id!, 'ack'); markRead([top.id]) }} />}
                <Button size="sm" variant="secondary" label="Buka di peta" icon={<MapPin aria-hidden="true" className="size-4" />} onClick={() => { markRead([top.id]); setDismissed(top.id); openMap(top) }} />
                {!phone && tunda}
              </div>
            </div>
            {/* Tutup: pusat 24 dari tepi atas dan kanan (mockup); layar sentuh 44 digeser lebih jauh ke sudut */}
            <span className="-mt-2 -mr-1 shrink-0 coarse:-mt-3 coarse:-mr-3"><IconButton size="sm" variant="ghost" label="Tutup" icon={<X aria-hidden="true" className="size-4" />} onClick={() => setDismissed(top.id)} /></span>
          </div>
          <div className={cn('flex min-h-8 items-center justify-between gap-4 border-t border-hairline pl-4 text-hint text-text-tertiary', phone ? 'pr-2' : 'pr-4')}>
            <span>{telegram ? 'Terkirim juga ke Telegram' : ''}</span>
            {/* Ponsel: Tunda sebagai teks kaki (target sentuh 44 lewat nm-hit), jadi kaki tetap 32 seperti mockup */}
            {phone
              ? <button type="button" aria-label="Tunda 1 jam" className="nm-hit cursor-pointer rounded-chip px-2 py-1 text-hint font-title text-muted hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent" onClick={() => snooze(top.id)}>Tunda 1 jam</button>
              : <span>tampil sampai diakui</span>}
          </div>
        </section>,
        inFlow ? slot! : document.body,
      )}
    </>
  )
}
