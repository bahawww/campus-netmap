// Data dan kerangka detail perangkat, dipisah dari DeviceDetail.tsx supaya halaman Perangkat bisa memuatnya lebih dulu
// (saat baris disorot atau ditekan) dan menahan panel lama tanpa menarik chunk peta.
import { Fragment, addTransitionType, startTransition, useCallback, useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { X } from '../icons'
import { isOpen, useAlarms } from '../alarms'
import { canEdit, useMe } from '../collab'
import { authed, history, type HourStat } from '../live'
import { useMetrics } from '../metrics/client'
import type { DeviceDetail as Detail } from '../metrics/types'
import { isTransitioning, withViewTransition } from '../router'
import { stripCopy } from '../labels'
import { DeviceStatus } from '../components/DeviceStatus'
import { Notice } from '../components/Notice'
import { PageHeader } from '../components/PageHeader'
import { PhoneBack } from '../shell/Shell'
import { IconButton, Skeleton } from '../ui'
import { cn } from '../ui/cn'
import { TypeTile } from './deviceGlyphs'
import { TYPE_LABEL, type DeviceRow } from './devicesModel'

// ---- Cache per id. week: undefined = belum dimuat, null = gagal dimuat
interface Entry { d?: Detail; missing?: boolean; week?: HourStat[] | null; t: number }
// shortcut: perangkat yang sedang terbuka ikut tergusur bila 60 perangkat lain dimuat sebelum sinkron metrik berikutnya (30 dtk);
// akibatnya hanya skeleton sampai sinkron itu
export const CACHE_MAX = 60
// Sesaat setelah dimuat tidak perlu diminta lagi (disorot lalu diklik); lebih lama dari itu tampil dulu, lalu divalidasi ulang
const FRESH_MS = 5000
export const useDetailCache = create<{ m: ReadonlyMap<string, Entry> }>(() => ({ m: new Map() }))
const entryOf = (id: string) => useDetailCache.getState().m.get(id)
function put(id: string, patch: Partial<Entry>) {
  const m = new Map(useDetailCache.getState().m)
  const prev = m.get(id)
  m.delete(id) // pindah ke urutan terbaru
  m.set(id, { t: 0, ...prev, ...patch })
  while (m.size > CACHE_MAX) m.delete(m.keys().next().value!)
  useDetailCache.setState({ m })
}
const isReady = (id: string) => { const e = entryOf(id); return !!e && (!!e.missing || (!!e.d && e.week !== undefined)) }
const isFresh = (id: string) => { const e = entryOf(id); return isReady(id) && Date.now() - e!.t < FRESH_MS && e!.t >= (useMetrics.getState().at ?? 0) }

// Satu permintaan per id yang dipakai bersama (sorot baris, panel yang menunggu, panel yang terpasang); dibatalkan saat pemakai terakhir pergi
interface Job { done: Promise<string | undefined>; ctl: AbortController; refs: number }
const jobs = new Map<string, Job>()
async function run(id: string, signal: AbortSignal): Promise<string | undefined> {
  const week = history(id, 168).then((w) => w, () => null).then((w) => {
    // Gagal: garis yang sudah ada tetap dipakai
    if (!signal.aborted) put(id, { week: w ?? entryOf(id)?.week ?? null })
  })
  let error: string | undefined
  try {
    const r = authed(await fetch(`/api/twin/devices/${encodeURIComponent(id)}`, { signal }))
    if (r.status === 404) put(id, { d: undefined, missing: true, t: Date.now() })
    else if (!r.ok) throw new Error(String(r.status))
    else {
      const d = (await r.json()) as Detail
      if (!signal.aborted) put(id, { d, missing: false, t: Date.now() })
    }
  } catch (e) { error = e instanceof Error ? e.message : String(e) }
  await week
  return error
}
/** done selesai (tidak pernah menolak) saat detail dan riwayat sudah dijawab; isinya pesan galat bila detail gagal. */
export function fetchDetail(id: string): { done: Promise<string | undefined>; release: () => void } {
  let job = jobs.get(id)
  if (!job) {
    const ctl = new AbortController()
    job = { ctl, refs: 0, done: run(id, ctl.signal) }
    jobs.set(id, job)
    const mine = job
    void job.done.then(() => { if (jobs.get(id) === mine) jobs.delete(id) })
  }
  const j = job
  j.refs++
  let held = true
  return {
    done: j.done,
    release: () => {
      if (!held) return
      held = false
      j.refs--
      // Ditunda: serah-terima (penahan panel melepas, panel baru mengambil) tidak boleh membatalkan permintaan yang sama
      setTimeout(() => { if (j.refs === 0 && jobs.get(id) === j) { jobs.delete(id); j.ctl.abort() } }, 50)
    },
  }
}
/** Muat lebih dulu setelah `delay`; kembalikan fungsi untuk membatalkannya. */
export function prefetchDetail(id: string, delay: number) {
  if (isFresh(id)) return () => {}
  let job: ReturnType<typeof fetchDetail> | undefined
  const t = setTimeout(() => { job = fetchDetail(id) }, delay)
  return () => { clearTimeout(t); job?.release() }
}

// Panel meluncur 380 ms (--motion-dur-panel)
const MOTION_MS = 400
/** Jalankan `fn` setelah transisi layar usai dan browser senggang; kembalikan fungsi pembatal. */
export function afterMotion(fn: () => void) {
  let idle: number | undefined
  let t = setTimeout(function wait() {
    if (isTransitioning()) t = setTimeout(wait, 50)
    else if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(fn, { timeout: 2000 })
    else fn()
  }, MOTION_MS)
  return () => { clearTimeout(t); if (idle !== undefined) window.cancelIdleCallback(idle) }
}

/** Detail satu perangkat. Pemanggil memakai key={id}, jadi galat tidak terbawa ke perangkat lain. */
export function useDetail(id: string) {
  const at = useMetrics((s) => s.at)
  const [tick, setTick] = useState(0)
  const [error, setError] = useState<string>()
  const entry = useDetailCache((s) => s.m.get(id))

  useEffect(() => {
    if (!tick && isFresh(id)) return
    let live = true
    let job: ReturnType<typeof fetchDetail> | undefined
    const go = () => { job = fetchDetail(id); void job.done.then((e) => { if (live) setError(e) }) }
    // Sudah ada yang tampil: validasi ulang menunggu gerak selesai
    const cancel = !tick && isReady(id) ? afterMotion(go) : void go()
    return () => { live = false; cancel?.(); job?.release() }
  }, [id, at, tick])

  const retry = useCallback(() => { setError(undefined); setTick((n) => n + 1) }, [])
  return { d: entry?.d, missing: entry?.missing, week: entry?.week, error, retry }
}

const HOLD_MS = 300
// J/K ditahan: selama id masih berganti lebih cepat dari ini, panel tidak dirender untuk perangkat yang cuma dilewati
const RAPID_MS = 120
/** Id yang ditampilkan panel detail. Pindah perangkat menahan id lama sampai data id baru siap (paling lama 300 ms, lalu skeleton),
 * kemudian bersilang-pudar. Buka, tutup, dan ganti tata letak (`place`) langsung mengikuti `id`. */
export function useShownId(id: string | undefined, place: 'phone' | 'page' | 'panel') {
  const [state, setState] = useState({ id, place })
  const last = useRef({ id, t: -Infinity })
  let shown = state.id
  if (state.place !== place || (id !== shown && (!id || !shown))) {
    setState({ id, place })
    shown = id
  }
  useEffect(() => {
    if (!id || id === shown) return
    let live = true
    const swap = () => {
      if (!live) return
      live = false
      const go = () => setState({ id, place })
      // Panel: hanya panel yang dipotret (React), daftar tetap hidup. Layar penuh: seluruh main lewat jenis 'view'.
      if (place === 'panel') startTransition(() => { addTransitionType('detail-swap'); go() })
      else withViewTransition(go)
    }
    const now = performance.now()
    const isRapid = last.current.id !== id && now - last.current.t < RAPID_MS
    if (last.current.id !== id) last.current = { id, t: now }
    const job = isReady(id) ? undefined : fetchDetail(id)
    const early = setTimeout(() => { if (job) void job.done.then(swap); else swap() }, isRapid ? RAPID_MS : 0)
    const late = setTimeout(swap, HOLD_MS)
    return () => { live = false; clearTimeout(early); clearTimeout(late); job?.release() }
  }, [id, shown, place])
  return shown
}

export type DetailLayout = 'panel' | 'page' | 'phone'

export const DummyNotice = () => (
  <Notice
    status="info"
    title="Data telemetri contoh (dummy)"
    description="Metrik CPU, memori, anomali, dan antarmuka perangkat ini memakai data simulasi."
  />
)

const BAND = ['Uptime 7 hari', 'Paket hilang', 'Port aktif']

/** Satu-satunya kerangka detail (chunk belum ada maupun data belum ada): susunan dan jarak sama dengan isi akhirnya,
 * kepala panel memakai data baris daftar yang sudah diketahui. */
export function DetailSkeleton({ id, layout, row, onClose }: { id?: string; layout: DetailLayout; row?: DeviceRow; onClose: () => void }) {
  const deviceId = id ?? row?.id
  const dummy = useMetrics((s) => s.summary?.source ?? s.source) === 'dummy'
  const alarms = useAlarms((s) => s.active)
  const role = useMe((s) => s.role)
  const editor = canEdit(role)
  const admin = role === 'admin'
  const alarm = deviceId ? alarms.find((a) => a.device === deviceId && a.state !== 'resolved') : undefined
  const openAlarm = alarm ? isOpen(alarm) : false
  const canAck = openAlarm && editor

  const panel = layout === 'panel'
  const phone = layout === 'phone'
  const page = layout === 'page'
  const calm = !row || row.tone === 'up' || row.tone === 'unknown'
  const showBox = !!alarm || !calm
  const hasActionRow = !!alarm && (!phone || canAck)
  const dead = row?.tone === 'down' || row?.tone === 'cut'
  const showNote = !admin || dead
  const place = row ? [TYPE_LABEL[row.type], stripCopy(row.buildingName), stripCopy(row.floorName), phone ? '' : stripCopy(row.room), ...(page ? [row.ip, row.model] : [])].filter(Boolean).join('\u00a0, ') : ''

  const pageActions = page ? (
    <>
      <div className="h-10 w-32 overflow-hidden rounded-pill coarse:h-11">
        <Skeleton width="100%" height="100%" radius={0} />
      </div>
      <div className="size-10 overflow-hidden rounded-pill coarse:size-11">
        <Skeleton width="100%" height="100%" radius={0} index={1} />
      </div>
    </>
  ) : undefined

  const head = (
    <>
      {row ? <TypeTile type={row.type} tone={row.tone} size="md" /> : <Skeleton width={40} height={40} radius={1} className="shrink-0" />}
      <div className="min-w-0 grow">
        {row ? (
          <PageHeader
            size={panel ? 'detail' : 'page'}
            title={row.name}
            badge={calm ? <DeviceStatus tone={row.tone === 'up' ? 'up' : 'unknown'} /> : undefined}
            subtitle={place}
            actions={pageActions}
          />
        ) : (
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex min-w-0 grow flex-col">
              <div className="flex h-8 items-center"><Skeleton width="55%" height={24} radius={1} /></div>
              <div className="mt-1 flex h-5 items-center max-lg:mt-0 max-lg:h-4"><Skeleton width="80%" height={12} radius={1} /></div>
            </div>
            {pageActions && <div className="flex items-center gap-2">{pageActions}</div>}
          </div>
        )}
      </div>
    </>
  )

  const box = showBox && (
    <div aria-hidden="true" className="flex items-start gap-3 rounded-panel bg-surface-subtle px-4 py-3">
      <span className="flex h-5 shrink-0 items-center">
        <Skeleton width={20} height={20} radius={1} />
      </span>
      <div className="flex min-w-0 grow flex-col">
        <span className="flex h-5 items-center"><Skeleton width="55%" height={16} radius={1} /></span>
        <span className="flex h-4 items-center"><Skeleton width="75%" height={12} radius={1} /></span>
        {row?.tone === 'cut' && !page && (
          <>
            <span className="flex h-4 items-center"><Skeleton width="85%" height={12} radius={1} /></span>
            <span className="flex h-4 items-center"><Skeleton width="50%" height={12} radius={1} /></span>
          </>
        )}
        {hasActionRow && (
          <span className="flex items-center gap-4 pt-1">
            {!phone && (
              <span className="flex h-4 items-center">
                <Skeleton width={96} height={12} radius={1} />
              </span>
            )}
            {canAck && (
              <span className="flex h-8 items-center coarse:h-11">
                <Skeleton width={64} height={24} radius={1} />
              </span>
            )}
          </span>
        )}
      </div>
    </div>
  )

  const band = (
    <div className="grid grid-cols-3 rule-t rule-b">
      {BAND.map((label, i) => (
        <div key={label} className={cn('flex min-w-0 flex-col gap-1 py-3', i > 0 && 'rule-l', panel ? (i > 0 ? 'px-4' : 'ps-6 pe-4') : i > 0 ? 'px-3' : 'pe-3')}>
          <span className="truncate text-caption text-fg-muted">{label}</span>
          <Skeleton width={56} height={32} radius={1} index={i} />
        </div>
      ))}
    </div>
  )

  const latencySkel = (
    <section aria-hidden="true" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-caption font-emphasis text-fg">Latensi 24 jam</span>
        <Skeleton width={80} height={16} radius={1} />
      </div>
      <Skeleton width="100%" height={140} radius={2} />
    </section>
  )

  const portsSkel = (
    <section aria-hidden="true" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-caption font-emphasis text-fg">Port</span>
        <Skeleton width={112} height={16} radius={1} />
      </div>
      <div className="grid grid-cols-12 gap-1">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="h-5 overflow-hidden rounded-badge">
            <Skeleton width="100%" height="100%" radius={0} index={i} />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-4">
        <Skeleton width={76} height={16} radius={1} />
        <Skeleton width={64} height={16} radius={1} />
        <Skeleton width={112} height={16} radius={1} />
      </div>
      <div className="flex h-8 items-center coarse:h-11">
        <Skeleton width={88} height={16} radius={1} />
      </div>
    </section>
  )

  const infoRows = phone
    ? ([['IP', 'w-28'], ['Model', 'w-36'], ['Uplink', 'w-40'], ['Lokasi', 'w-44']] as const)
    : ([['IP', 'w-28'], ['Model', 'w-36'], ['Firmware', 'w-24'], ['Uplink', 'w-40'], ['Lokasi', 'w-44']] as const)
  const infoSkel = (
    <div aria-hidden="true" className="grid items-baseline gap-x-4 gap-y-2" style={{ gridTemplateColumns: `${phone ? '4rem' : '4.5rem'} minmax(0, 1fr)` }}>
      {infoRows.map(([lbl, w], i) => (
        <Fragment key={lbl}>
          <span className={cn('flex items-center text-caption text-fg-muted', i === 0 ? 'min-h-8 coarse:min-h-11' : 'min-h-5')}>{lbl}</span>
          <span className={cn('flex items-center', i === 0 ? 'min-h-8 coarse:min-h-11' : 'min-h-5')}>
            <Skeleton height={16} radius={1} className={w} index={i} />
          </span>
        </Fragment>
      ))}
    </div>
  )

  return (
    <div role="status" aria-label="Memuat detail perangkat" className={cn('flex w-full flex-col', panel ? 'min-h-full grow' : 'gap-6', phone ? 'pb-2' : !panel && 'px-split pt-1 pb-12 lg:px-10')}>
      {phone && <PhoneBack label="Perangkat" href="/perangkat" onBack={onClose} />}
      {panel ? (
        <>
          <div className="flex flex-col gap-4 px-6 pt-5 pb-4">
            {dummy && <DummyNotice />}
            <div className="-me-2 flex items-start gap-3">
              {head}
              <span className="flex shrink-0 items-center gap-1">
                <div className="size-8 overflow-hidden rounded-pill coarse:size-11">
                  <Skeleton width="100%" height="100%" radius={0} />
                </div>
                <IconButton size="sm" variant="ghost" label="Tutup detail" icon={<X aria-hidden="true" size={16} />} onClick={onClose} />
              </span>
            </div>
            {box}
          </div>
          {band}
          <div className="flex flex-col gap-4 px-6 pt-4 pb-6">
            {latencySkel}
            {portsSkel}
            {infoSkel}
          </div>
          <div className="nm-sticky-foot sticky bottom-0 mt-auto flex flex-col gap-2 bg-surface px-6 py-4 rule-t">
            <div className="h-10 overflow-hidden rounded-pill coarse:h-11">
              <Skeleton width="100%" height="100%" radius={0} />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="h-8 overflow-hidden rounded-pill coarse:h-11">
                <Skeleton width="100%" height="100%" radius={0} />
              </div>
              <div className="h-8 overflow-hidden rounded-pill coarse:h-11">
                <Skeleton width="100%" height="100%" radius={0} index={1} />
              </div>
              <div className="h-8 overflow-hidden rounded-pill coarse:h-11">
                <Skeleton width="100%" height="100%" radius={0} index={2} />
              </div>
            </div>
            {showNote && (
              <div className="flex items-start gap-2">
                <Skeleton width={16} height={16} radius={1} className="shrink-0" />
                <div className="flex min-w-0 grow flex-col">
                  <span className="flex h-4 items-center"><Skeleton width="90%" height={12} radius={1} /></span>
                  {admin && dead && <span className="flex h-4 items-center"><Skeleton width="70%" height={12} radius={1} /></span>}
                </div>
              </div>
            )}
          </div>
        </>
      ) : phone ? (
        <>
          {dummy && <DummyNotice />}
          <div className="flex items-center gap-4">{head}</div>
          {box}
          <div className="grid grid-cols-2 gap-3">
            {(alarm || editor) && (
              <div className="h-ctl overflow-hidden rounded-pill">
                <Skeleton width="100%" height="100%" radius={0} />
              </div>
            )}
            <div className={cn('h-ctl overflow-hidden rounded-pill', !alarm && !editor && 'col-span-2')}>
              <Skeleton width="100%" height="100%" radius={0} index={1} />
            </div>
          </div>
          <div className={cn('grid h-10 items-center gap-1 rounded-pill bg-surface-subtle p-1 coarse:h-11', admin ? 'grid-cols-3' : 'grid-cols-2')}>
            <div className="h-full overflow-hidden rounded-pill">
              <Skeleton width="100%" height="100%" radius={0} />
            </div>
            <div className="h-full overflow-hidden rounded-pill">
              <Skeleton width="100%" height="100%" radius={0} index={1} />
            </div>
            {admin && (
              <div className="h-full overflow-hidden rounded-pill">
                <Skeleton width="100%" height="100%" radius={0} index={2} />
              </div>
            )}
          </div>
          {band}
          {latencySkel}
          {infoSkel}
          {portsSkel}
        </>
      ) : (
        <>
          {dummy && <DummyNotice />}
          <div className="flex items-center gap-4">{head}</div>
          {box}
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-1 pb-2 rule-b">
              <div className="h-8 w-24 overflow-hidden rounded-pill coarse:h-11">
                <Skeleton width="100%" height="100%" radius={0} />
              </div>
              <div className="h-8 w-20 overflow-hidden rounded-pill coarse:h-11">
                <Skeleton width="100%" height="100%" radius={0} index={1} />
              </div>
              {admin && (
                <div className="h-8 w-20 overflow-hidden rounded-pill coarse:h-11">
                  <Skeleton width="100%" height="100%" radius={0} index={2} />
                </div>
              )}
            </div>
            <div className="grid items-start gap-8 xl:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-6">
                {band}
                {latencySkel}
                {portsSkel}
              </div>
              <div className="flex min-w-0 flex-col gap-6">
                {infoSkel}
                <Skeleton width="100%" height={64} radius={2} />
                <Skeleton width="100%" height={224} radius={3} />
              </div>
            </div>
          </div>
        </>
      )}
      <span className="sr-only">Memuat detail perangkat…</span>
    </div>
  )
}
