// Alarm sebagai daftar + detail. Desktop (lg+): dua kartu, daftar 400 px kiri dan detail kanan, masing-masing bergulir sendiri.
// Di bawah lg daftar dan detail bergantian (detail menggantikan daftar, aksi menempel di bawah). Seleksi hidup di URL: /alarm/:id.
// Alarm turunan (anak, berstatus Terputus) digabung ke penyebabnya: ringkasan di baris induk, dibuka saat induk atau anaknya terpilih.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronRight, MapPin, MoreHorizontal, Network, Send } from '../icons'
import { alarmAction, type Alarm } from '../alarms'
import { usePending } from '../pending'
import { EmptyFigure } from '../components/EmptyFigure'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { useDataStore } from '../dataStore'
import { Notice } from '../components/Notice'
import { ListSkeleton } from '../components/SplitPane'
import { toast } from '../toast'
import { devicePath, navigate, onLinkClick } from '../router'
import { useSplitNav, useWide } from '../splitNav'
import { alarmStatusTone, orderAlarms } from '../alarmView'
import { alarmKindLabel } from '../labels'
import { Button, Card, DropdownMenu, EmptyState, Heading, IconButton, StatusDot, TextInput, type MenuItem, type StatusDotVariant } from '../ui'
import { cn } from '../ui/cn'
import { FRAME, LINK, alarmTitle, dayOrTime, dur, isKid, kidNoun, levelOf, shortDur, stamp, useDevicePlaces, when, whenZ, type DevicePlace } from './alarmFormat'
import { DisconnectedRing, LevelTag } from './alarmParts'

// Titik baris: penyebab terbuka sesuai tingkat (Kritis merah, Peringatan kuning); alarm terdampak (anak) kuning, diredam tenang, selesai hijau.
// Warna selalu didampingi label teks yang sama untuk pembaca layar.
const dotOf = (a: Alarm): StatusDotVariant => {
  if (a.state === 'resolved') return 'success'
  if (a.suppressed) return 'neutral'
  if (a.parent) return 'warning'
  return levelOf(a) === 'kritis' ? 'error' : 'warning'
}
const dotLabel = (a: Alarm) => {
  if (a.parent && a.state !== 'resolved') return 'Terdampak'
  const st = alarmStatusTone(a).label
  return a.state === 'resolved' || a.suppressed ? st : `${levelOf(a) === 'kritis' ? 'Kritis' : 'Peringatan'}, ${st}`
}

type Place = (id: string) => DevicePlace

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'

function AlarmRow({ a, kids, now, selectedId, expanded, last, tabbableId, hrefOf, pending, placeOf }: {
  a: Alarm
  kids: readonly Alarm[]
  now: number
  selectedId: number | null
  expanded: boolean
  last: boolean
  tabbableId: string | null
  hrefOf: (id: string) => string
  pending: (id: number) => string | undefined
  placeOf: Place
}) {
  const id = String(a.id)
  const selected = a.id === selectedId
  const done = a.state === 'resolved'
  const p = placeOf(a.device)
  const meta = [a.suppressed && !done ? 'Diredam' : '', p.place || alarmKindLabel(a.kind), done ? `lama ${shortDur((a.resolved_at ?? now) - a.opened)}` : ''].filter(Boolean).join(' · ')
  // H8: kanal notifikasi sebagai ikon dengan tooltip, bukan teks "3× Telegr…" yang terpotong
  const tg = a.escalations > 0 ? `Dikirim ke Telegram ${a.escalations} kali` : ''
  const ack = a.ack_by ? <><span className="font-title text-fg">{a.ack_by}</span> mengakui{a.note ? `: "${a.note}"` : ''}</> : a.note
  return (
    <div data-pending={pending(a.id)} className={cn('border-b border-hairline transition-colors duration-fast ease-out', last && 'lg:border-b-0', selected ? 'bg-surface-accent' : 'hover:bg-background-muted')}>
      <a
        data-id={id}
        href={hrefOf(id)}
        role="option"
        aria-selected={selected}
        tabIndex={id === tabbableId ? 0 : -1}
        onClick={(e) => onLinkClick(e)}
        className={cn('grid w-full gap-x-3 py-3 pr-4 pl-5 max-lg:px-0', FOCUS_RING)}
        style={{ gridTemplateColumns: '0.5rem minmax(0,1fr) auto' }}
      >
        <span className="flex h-5 items-center"><StatusDot variant={dotOf(a)} label={dotLabel(a)} /></span>
        <span className="min-w-0 text-body font-title text-fg wrap-anywhere">{alarmTitle(a)}</span>
        <span className="flex h-5 items-center gap-2 text-hint text-text-tertiary tabular-nums whitespace-nowrap">
          {tg && (
            <span title={tg} className="inline-flex items-center gap-1">
              <Send aria-hidden="true" className="size-3 shrink-0" />
              <span aria-hidden="true">{a.escalations}</span>
              <span className="sr-only">{tg}</span>
            </span>
          )}
          {done ? dayOrTime(a.resolved_at ?? a.opened, now) : shortDur(now - a.opened)}
        </span>
        <span className="col-start-2 col-end-4 min-w-0 text-caption text-muted tabular-nums wrap-anywhere">{meta}</span>
        {ack && <span className="col-start-2 col-end-4 mt-2 rounded-ctl bg-background-muted px-3 py-1 text-caption text-muted wrap-anywhere">{ack}</span>}
        {kids.length > 0 && (
          <span className="col-start-2 col-end-4 mt-2 flex min-w-0 items-center gap-2 text-caption text-muted">
            {expanded
              ? <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />
              : <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />}
            <DisconnectedRing />
            <span className="min-w-0"><span className="font-title text-fg">{kidNoun(kids, placeOf)} terputus</span>, digabung ke alarm ini</span>
          </span>
        )}
      </a>
      {expanded && kids.length > 0 && (
        <div role="group" aria-label={`Terdampak oleh ${a.name || a.device}`} className="mr-4 mb-3 ml-12 border-l border-border-emphasized pl-2">
          {kids.map((k) => {
            const kid = String(k.id)
            return (
              <a
                key={kid}
                data-id={kid}
                data-pending={pending(k.id)}
                href={hrefOf(kid)}
                role="option"
                aria-selected={k.id === selectedId}
                tabIndex={kid === tabbableId ? 0 : -1}
                onClick={(e) => onLinkClick(e)}
                className={cn('flex min-h-7 items-center gap-2 rounded-ctl px-2 text-caption coarse:min-h-11', FOCUS_RING, k.id === selectedId ? 'bg-surface-accent' : 'hover:bg-background-muted')}
              >
                <DisconnectedRing />
                <span className="text-fg">{k.name || k.device}</span>
                <span className="min-w-0 truncate text-text-tertiary">{placeOf(k.device).device?.room}</span>
                <span className="ml-auto shrink-0 text-hint text-text-tertiary">{k.state === 'resolved' ? 'Pulih' : 'Terputus'}</span>
              </a>
            )
          })}
        </div>
      )}
    </div>
  )
}

// Baris perangkat di kolom Terdampak (mockup alarm-d .impr): tinggi 40, nama 13/16 medium, sub 12/16 tersier, kata kanan 12
// sekunder ("Penyebab" ikut sekunder seperti render mockup; ikon jaringan sudah menandai penyebab). Penyebab: ikon jaringan,
// anak: cincin Terputus.
function ImpactRow({ lead, title, sub, trail, href, className }: { lead: ReactNode; title: string; sub: string; trail: string; href?: string; className?: string }) {
  const body = (
    <>
      <span className="flex w-4 shrink-0 justify-center text-text-tertiary">{lead}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-caption leading-4 font-title text-fg">{title}</span>
        {sub && <span className="block truncate text-hint leading-4 text-text-tertiary tabular-nums slashed-zero">{sub}</span>}
      </span>
      <span className="shrink-0 text-hint text-muted">{trail}</span>
    </>
  )
  const cls = cn('flex min-h-10 items-center gap-3 border-b border-hairline last:border-b-0 coarse:min-h-11', className)
  return href
    ? <a href={href} onClick={(e: MouseEvent<HTMLAnchorElement>) => onLinkClick(e)} className={cn(cls, 'hover:bg-background-muted', FOCUS_RING)}>{body}</a>
    : <div className={cls}>{body}</div>
}

// Satu sel fakta. Desktop (lg+): 4 kolom Dibuka, Durasi, Terdampak, Ditangani. HP (mockup detail 390): 2 x 2 Dibuka, Terdampak,
// Ditangani, Mati 30 hari (durasi sudah tampil di baris tag). Garis pemisah per sel mengikuti posisinya di tiap tata letak.
const FACT_CELL = {
  opened: 'max-lg:pl-0',
  span: 'border-l max-lg:hidden',
  impact: 'border-l',
  handled: 'lg:border-l max-lg:border-t max-lg:pl-0',
  repeat: 'border-t border-l lg:hidden',
} as const
function Fact({ at, label, value, none }: { at: keyof typeof FACT_CELL; label: string; value: string; none?: boolean }) {
  return (
    <div className={cn('min-w-0 border-hairline px-4 py-3 lg:px-6', FACT_CELL[at])}>
      <dt className="text-hint text-muted">{label}</dt>
      <dd className={cn('mt-1 text-title tabular-nums wrap-break-word', none ? 'font-body text-text-tertiary' : 'font-title text-fg')}>{value}</dd>
    </div>
  )
}

function AlarmDetail({ alarm: a, all, edit, now, search, placeOf, onDone, onManageMaint, onBack }: {
  alarm: Alarm
  all: readonly Alarm[]
  edit: boolean
  now: number
  search: string
  placeOf: Place
  onDone: () => void
  onManageMaint: () => void
  onBack: () => void
}) {
  const data = useDataStore((s) => s.data)
  const [draft, setDraft] = useState(a.note ?? '')
  const pend = usePending((s) => s.ops.find((o) => o.target === `alarm:${a.id}`))
  const root = useRef<HTMLDivElement>(null)

  const name = a.name || a.device
  const kids = useMemo(() => all.filter((x) => isKid(x, a)), [all, a])
  const parent = a.parent ? all.find((x) => x.id === a.parent) : undefined
  const open = a.state !== 'resolved'
  const level = levelOf(a)
  const p = placeOf(a.device)
  const failed = pend?.status === 'failed' ? pend.error : undefined // tampil seketika; kegagalan muncul di sini dan sebagai toast dari alarms.ts
  const canAck = edit && a.state === 'open'
  const span = (a.resolved_at ?? now) - a.opened

  // Perangkat dan jenis yang sama dalam 30 hari, dari data yang dimuat (aktif + 100 riwayat terakhir)
  const repeats = useMemo(() => all
    .filter((x) => x.id !== a.id && x.device === a.device && x.kind === a.kind && x.opened >= (now || a.opened) - 30 * 86_400_000)
    .sort((x, y) => y.opened - x.opened), [all, a, now])

  const toTwin = () => {
    if (data && kids.length > 0 && open) {
      const imp = impactOf(buildGraph(data.devices, data.links), data.devices, [a.device])
      useAnalysis.getState().setImpactId(a.device)
      useAnalysis.getState().set({ kind: 'impact', devices: [a.device, ...imp.affected], links: imp.lostLinks, source: a.device })
      navigate('/digital-twin')
      return
    }
    navigate(`/digital-twin?node=${encodeURIComponent(a.device)}`)
  }
  const ackNow = () => {
    alarmAction(a.id, 'ack'); toast.success(`Alarm ${name} ditangani.`); onDone()
    // Tombol Akui hilang sesudah diakui: fokus pindah ke aksi berikutnya, bukan <body>
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>('[data-actions] button')?.focus())
  }
  const saveNote = () => {
    alarmAction(a.id, 'note', { note: draft.trim() })
    toast.success('Catatan alarm disimpan.')
    onDone()
  }

  const more: MenuItem[] = [
    { id: 'device', label: 'Buka perangkat', onClick: () => navigate(devicePath(a.device)) },
    ...(a.suppressed && open ? [{ id: 'maint', label: 'Kelola pemeliharaan', onClick: onManageMaint }] : []),
  ]
  // Desktop: kapsul bergaris di samping Akui; HP: tombol polos di kepala detail (mockup)
  const moreMenu = (variant: 'secondary' | 'ghost') => (
    <DropdownMenu
      alignment="end"
      button={{ size: 'md', variant, label: 'Aksi lain', icon: <MoreHorizontal aria-hidden="true" className="size-4 shrink-0" />, children: <span className="sr-only">Aksi lain</span> }}
      items={more}
    />
  )

  const describe = [
    open
      ? level === 'kritis' ? `Tidak membalas ping sejak ${whenZ(a.opened, now)}.` : `${alarmKindLabel(a.kind)} sejak ${whenZ(a.opened, now)}.`
      : `Selesai ${when(a.resolved_at ?? a.opened, now)} setelah ${dur(span)}.`,
    kids.length > 0 && `${kidNoun(kids, placeOf)} di bawahnya ${open ? 'Terputus' : 'ikut terputus'}.`,
    parent && `Terputus karena ${alarmTitle(parent)}.`,
  ].filter(Boolean).join(' ')

  const steps: { key: string; label: string; src?: string; at?: number; tone: StatusDotVariant; strong?: boolean }[] = [
    { key: 'open', label: level === 'kritis' ? 'Ping gagal, alarm dibuka' : `${alarmKindLabel(a.kind)}, alarm dibuka`, src: 'Campus NetMap', at: a.opened, tone: level === 'kritis' && !a.parent ? 'error' : 'warning', strong: true },
    ...(kids.length > 0 ? [{ key: 'kids', label: `${kidNoun(kids, placeOf)} berstatus Terputus, digabung ke alarm ini`, src: 'Campus NetMap', at: Math.min(...kids.map((k) => k.opened)), tone: 'neutral' as const }] : []),
    ...(a.escalations > 0 ? [{ key: 'esc', label: `Dieskalasi ke Telegram ${a.escalations}×`, tone: 'warning' as const }] : []),
    ...(a.ack_at || a.state === 'ack' ? [{ key: 'ack', label: a.ack_by ? `Diakui oleh ${a.ack_by}` : 'Diakui', at: a.ack_at ?? undefined, tone: 'info' as const }] : []),
    a.resolved_at
      ? { key: 'done', label: 'Selesai, perangkat kembali normal', at: a.resolved_at, tone: 'success' }
      : { key: 'now', label: `Masih berjalan ${dur(now - a.opened)}`, tone: 'neutral' },
  ]

  const stampCol = steps.every((s) => s.at === undefined || stamp(s.at, now).length <= 8) ? '4rem' : '5.5rem'
  const cause = parent ?? (kids.length > 0 ? a : undefined)
  const causePlace = cause ? placeOf(cause.device) : p
  const impactTitle = kids.length || parent ? 'Terdampak' : 'Perangkat'
  // HP (mockup detail 390): "AP terdampak" tanpa baris penyebab bila penyebabnya alarm ini sendiri
  const kidType = kids.length && !parent ? kidNoun(kids, placeOf).replace(/^\S+\s/, '') : ''
  const phoneImpactTitle = kidType ? `${kidType[0].toUpperCase()}${kidType.slice(1)} terdampak` : impactTitle
  const selfCause = !!cause && cause.id === a.id

  return (
    <div ref={root} data-pending={pend?.status} className="flex min-h-full flex-col @container">
      {/* HP: kepala detail dengan kembali ke daftar dan aksi lain */}
      <div className="sticky top-0 z-10 flex h-13 items-center gap-1 border-b border-hairline bg-bg lg:hidden">
        <IconButton size="md" variant="ghost" label="Kembali ke daftar alarm" icon={<ArrowLeft aria-hidden="true" className="size-5 shrink-0" />} onClick={onBack} />
        <span className="flex-1 text-title font-title text-fg">Alarm</span>
        {moreMenu('ghost')}
      </div>

      <div className="flex flex-col gap-4 py-4 @2xl:flex-row @2xl:items-start @2xl:gap-6 lg:px-6 lg:py-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-hint text-text-tertiary tabular-nums">
            {a.parent ? <span className="inline-flex items-center gap-1"><DisconnectedRing />Terputus</span> : <LevelTag level={level} />}
            <span>#{a.id}</span>
            <span aria-hidden="true">·</span>
            <span className="lg:hidden">{dur(span)}</span>
            <span className="max-lg:hidden">{p.place || alarmKindLabel(a.kind)}</span>
          </div>
          <Heading level={2} size="detail" className="mt-2 wrap-break-word max-lg:text-page">{alarmTitle(a)}</Heading>
          <p className="mt-1 text-secondary text-muted wrap-break-word"><span className="lg:hidden">{p.place ? `${p.place}. ` : ''}</span>{describe}</p>
        </div>
        <div data-actions className="flex shrink-0 items-center gap-2 max-lg:hidden">
          <Button size="md" variant="secondary" label="Lihat di twin" icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onClick={toTwin} />
          {canAck && <Button size="md" variant="primary" label="Akui" icon={<Check aria-hidden="true" className="size-4 shrink-0" />} onClick={ackNow} />}
          {moreMenu('secondary')}
        </div>
      </div>

      {(failed || (!!a.suppressed && open)) && (
        <div className="flex flex-col gap-2 pb-4 lg:px-6">
          {failed && <Notice status="error" title="Aksi alarm gagal" description={failed} />}
          {!!a.suppressed && open && (
            <Notice
              status="warning"
              title="Diredam oleh jendela pemeliharaan"
              description="Notifikasi Telegram tidak dikirim selama jendela aktif."
              action={<Button size="sm" label="Kelola pemeliharaan" variant="secondary" onClick={onManageMaint} />}
            />
          )}
        </div>
      )}

      <dl className="grid grid-cols-2 border-y border-hairline lg:grid-cols-4">
        <Fact at="opened" label="Dibuka" value={whenZ(a.opened, now)} />
        <Fact at="span" label="Durasi" value={dur(span)} />
        <Fact at="impact" label="Terdampak" value={kids.length ? kidNoun(kids, placeOf) : 'Tidak ada'} none={!kids.length} />
        {open
          ? <Fact at="handled" label="Ditangani" value={a.ack_by ?? (a.state === 'ack' ? 'Diakui' : 'Belum ada')} none={a.state === 'open'} />
          : <Fact at="handled" label="Selesai" value={whenZ(a.resolved_at ?? a.opened, now)} />}
        <Fact at="repeat" label={level === 'kritis' ? 'Mati 30 hari' : 'Terjadi 30 hari'} value={`${repeats.length + 1} kali`} />
      </dl>

      <div className="flex flex-1 flex-col gap-6 py-4 @2xl:grid @2xl:gap-0 @2xl:py-0" style={{ gridTemplateColumns: 'minmax(0,1fr) 15.5rem' }}>
        <div className="flex min-w-0 flex-col gap-6 @2xl:px-6 @2xl:py-4">
          <section aria-label="Garis waktu" className="min-w-0">
            <h3 className="flex h-6 items-center text-body font-title text-fg">Garis waktu</h3>
            <ol className="mt-2 flex flex-col">
              {steps.map((s, i) => (
                // Kolom jam 64 (mockup) bila semua cap hari ini ("14.50.57"); 88 bila ada cap bertanggal ("18 Des 14.51")
                <li key={s.key} className="grid gap-x-2 py-1" style={{ gridTemplateColumns: `${stampCol} 1rem minmax(0,1fr)` }}>
                  {s.at !== undefined
                    ? <time dateTime={new Date(s.at).toISOString()} className="text-hint text-text-tertiary tabular-nums slashed-zero whitespace-nowrap">{stamp(s.at, now)}</time>
                    : <span aria-hidden="true" />}
                  {/* Rel garis rambut dari titik ke titik berikutnya; langkah terakhir tanpa rel */}
                  <span className={cn('relative flex justify-center', i < steps.length - 1 && 'after:absolute after:top-3 after:-bottom-4 after:left-1/2 after:w-px after:bg-hairline')}>
                    <span className="relative z-1 flex h-5 items-center"><StatusDot variant={s.tone} label={s.label} /></span>
                  </span>
                  <span className="text-caption text-fg">
                    <span className={cn(s.strong && 'font-title')}>{s.label}</span>
                    {s.src && <span className="text-hint text-text-tertiary"> · {s.src}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </section>
          {a.note && (
            <section aria-label="Catatan" className="min-w-0">
              <h3 className="flex h-6 items-center text-body font-title text-fg">Catatan</h3>
              <p className="mt-2 text-caption text-fg wrap-break-word">{a.note}</p>
            </section>
          )}
        </div>
        <section aria-label={impactTitle} className="min-w-0 @2xl:border-l @2xl:border-hairline @2xl:px-5 @2xl:py-4">
          <div className="flex h-6 items-center justify-between gap-2">
            <h3 className="text-body font-title text-fg"><span className="max-lg:hidden">{impactTitle}</span><span className="lg:hidden">{phoneImpactTitle}</span></h3>
            <button type="button" onClick={toTwin} className={cn(LINK, 'max-lg:hidden')}>Di twin <ArrowRight aria-hidden="true" className="size-4 shrink-0" /></button>
          </div>
          <div className="mt-2 flex flex-col">
            <ImpactRow
              className={selfCause ? 'max-lg:hidden' : undefined}
              lead={<Network aria-hidden="true" className="size-4" />}
              title={cause ? cause.name || cause.device : name}
              sub={[causePlace.device?.ip, causePlace.device?.room].filter(Boolean).join(' · ')}
              trail={cause ? 'Penyebab' : alarmStatusTone(a).label}
              href={parent ? `/alarm/${parent.id}${search}` : devicePath(a.device)}
            />
            {(parent ? [a] : kids).map((k) => {
              const kp = placeOf(k.device)
              return (
                <ImpactRow
                  key={k.id}
                  lead={<DisconnectedRing />}
                  title={k.name || k.device}
                  sub={[kp.device?.room, kp.device?.ip].filter(Boolean).join(' · ')}
                  trail={k.state === 'resolved' ? 'Pulih' : 'Terputus'}
                  href={k.id === a.id ? undefined : `/alarm/${k.id}${search}`}
                />
              )
            })}
          </div>
          {repeats.length > 0 && (
            <p className="mt-4 rounded-ctl bg-background-muted px-3 py-2 text-caption text-muted">
              {name} {alarmKindLabel(a.kind).toLowerCase()} <span className="font-title text-fg">{repeats.length + 1} kali</span> dalam 30 hari. Terakhir {dayOrTime(repeats[0].opened, now)}, {dur((repeats[0].resolved_at ?? now) - repeats[0].opened)}.
            </p>
          )}
        </section>
      </div>

      {edit && open && (
        <form className="flex items-center gap-2 border-t border-hairline py-4 lg:px-6" onSubmit={(e) => { e.preventDefault(); saveNote() }}>
          <TextInput
            size="md"
            label={`Catatan alarm ${name}`}
            isLabelHidden
            className="min-w-0 flex-1"
            value={draft}
            onChange={(v) => setDraft(v.slice(0, 500))}
            placeholder="Tulis catatan untuk tim, misalnya langkah yang sudah dicek"
          />
          <Button size="md" label="Kirim" variant="secondary" type="submit" isDisabled={draft.trim() === (a.note ?? '').trim()} />
        </form>
      )}

      {/* HP: aksi menempel di bawah, dua tombol sama lebar */}
      <div className="sticky bottom-0 z-10 grid grid-cols-2 gap-2 border-t border-hairline bg-bg py-3 lg:hidden">
        <Button size="md" variant="secondary" label="Lihat di twin" icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onClick={toTwin} className={cn('w-full', !canAck && 'col-span-2')} />
        {canAck && <Button size="md" variant="primary" label="Akui" icon={<Check aria-hidden="true" className="size-4 shrink-0" />} onClick={ackNow} className="w-full" />}
      </div>
    </div>
  )
}

export function AlarmSplit({ rows, all, selectedId, edit, now, search, listHeader, listFooter, listState, empty, loaded, listKey, scrollKey, sortByLevel, onDone, onManageMaint, onClose }: {
  rows: readonly Alarm[] // daftar tab ini setelah filter
  all: readonly Alarm[] // aktif + riwayat, untuk mencari induk dan anak
  selectedId: number | null
  edit: boolean
  now: number
  search: string
  listHeader: ReactNode // kepala kartu daftar (hitungan + filter status)
  listFooter?: ReactNode // kaki kartu daftar (selesai hari ini, rata-rata pulih)
  listState: ReactNode | null // memuat / galat: menggantikan daftar
  empty: ReactNode // daftar kosong
  loaded: boolean // data cukup untuk menyimpulkan alarm terpilih memang tidak ada
  listKey?: string // berganti saat filter berganti: daftar dipasang ulang dan memudar masuk
  scrollKey?: string // berganti saat filter atau pencarian berganti: daftar digulir ke atas
  sortByLevel?: boolean // tab Aktif: urut menurut urgensi (Kritis dulu, lalu urutan orderAlarms)
  onDone: () => void
  onManageMaint: () => void
  onClose: () => void
}) {
  const placeOf = useDevicePlaces()
  // Induk + anaknya (anak hanya yang ikut daftar ini). Urutan dasar dari orderAlarms; tab Aktif menaruh Kritis di atas, diredam paling bawah.
  const groups = useMemo(() => {
    const out: { alarm: Alarm; kids: Alarm[] }[] = []
    for (const r of orderAlarms(rows)) {
      if (r.child && out.length) out[out.length - 1].kids.push(r.alarm)
      else out.push({ alarm: r.alarm, kids: [] })
    }
    if (!sortByLevel) return out
    const rank = (a: Alarm) => (a.suppressed ? 2 : levelOf(a) === 'kritis' ? 0 : 1)
    return out.map((g, i) => ({ g, i })).sort((x, y) => rank(x.g.alarm) - rank(y.g.alarm) || x.i - y.i).map((x) => x.g)
  }, [rows, sortByLevel])
  // Desktop (mockup Alarm 1440): tanpa seleksi di URL, alarm teratas tampil di detail. URL tetap /alarm (tanpa navigasi),
  // jadi Kembali, tautan dalam, dan Esc tetap seperti sebelumnya; j/k dan klik baru menulis /alarm/:id.
  const wide = useWide()
  const autoId = selectedId === null && wide && !listState ? groups[0]?.alarm.id ?? null : null
  const shownId = selectedId ?? autoId
  const openGroup = groups.find((g) => g.alarm.id === shownId || g.kids.some((k) => k.id === shownId))?.alarm.id
  const ids = useMemo(() => groups.flatMap((g) => [String(g.alarm.id), ...(g.alarm.id === openGroup ? g.kids.map((k) => String(k.id)) : [])]), [groups, openGroup])
  const ops = usePending((s) => s.ops)
  const selected = shownId === null ? undefined : all.find((a) => a.id === shownId)
  const detailRef = useRef<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const hrefOf = (id: string) => `/alarm/${id}${search}`
  const nav = useSplitNav({
    ids,
    selectedId: shownId === null ? null : String(shownId),
    onSelect: (id) => navigate(hrefOf(id), { replace: true }),
    onOpen: (id) => navigate(hrefOf(id)),
    onClear: onClose,
    listRef,
    detailRef,
  })
  const showDetail = selectedId !== null
  const pending = (id: number) => ops.find((o) => o.target === `alarm:${id}`)?.status

  // Urutan berubah (mis. sesudah Akui): baris terpilih tetap terlihat di daftar
  useEffect(() => {
    if (selectedId === null) return
    listRef.current?.querySelector<HTMLElement>(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [ids, selectedId])
  // Filter atau pencarian berganti: daftar kembali ke atas supaya hasil pertama terlihat
  const prevScroll = useRef(scrollKey)
  useLayoutEffect(() => {
    if (prevScroll.current === scrollKey) return
    prevScroll.current = scrollKey
    scrollRef.current?.scrollTo(0, 0)
  }, [scrollKey])
  useLayoutEffect(() => { detailRef.current?.scrollTo?.(0, 0) }, [shownId])

  const list = listState ?? (groups.length === 0 ? <div className="fade-in px-5 py-6 max-lg:px-0">{empty}</div> : (
    // fade-in: daftar memudar masuk saat menggantikan kerangka atau saat filter berganti (key)
    <div key={listKey} ref={listRef} role="listbox" aria-label="Daftar alarm" onKeyDown={nav.onKeyDown} className="fade-in">
      {groups.map(({ alarm: a, kids }, i) => (
        <AlarmRow
          key={a.id}
          a={a}
          kids={kids}
          now={now}
          selectedId={shownId}
          expanded={nav.wide && a.id === openGroup}
          last={i === groups.length - 1}
          tabbableId={nav.tabbableId}
          hrefOf={hrefOf}
          pending={pending}
          placeOf={placeOf}
        />
      ))}
    </div>
  ))

  return (
    <div className="flex min-h-0 flex-col gap-4 lg:h-full lg:flex-row">
      <Card padding={0} className={cn('flex min-h-0 flex-col lg:w-100 lg:flex-none', FRAME, showDetail && 'max-lg:hidden')}>
        <section aria-label="Daftar alarm" className="flex min-h-0 flex-1 flex-col">
          {/* HP (mockup 390): tanpa kepala dan kaki kartu; daftar mulai dengan garis rambut di bawah baris chip */}
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-hairline pr-2 pl-5 text-caption text-muted max-lg:hidden">{listHeader}</div>
          <div ref={scrollRef} className="relative border-hairline max-lg:border-t lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain">{list}</div>
          {listFooter && <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-hairline px-5 text-caption text-muted tabular-nums max-lg:hidden">{listFooter}</div>}
        </section>
      </Card>
      <Card padding={0} className={cn('flex min-h-0 min-w-0 flex-1 flex-col', FRAME, !showDetail && 'max-lg:hidden')}>
        <section
          ref={detailRef}
          tabIndex={-1}
          aria-label="Detail alarm"
          className="relative flex min-h-0 flex-1 flex-col focus:outline-none lg:overflow-y-auto lg:overscroll-contain"
        >
          {selected ? (
            <AlarmDetail key={selected.id} alarm={selected} all={all} edit={edit} now={now} search={search} placeOf={placeOf} onDone={onDone} onManageMaint={onManageMaint} onBack={onClose} />
          ) : selectedId !== null ? (
            <div className="px-6 py-6 max-lg:px-0">
              {loaded ? (
                <EmptyState
                  icon={<EmptyFigure name="Query" label="Query: alarm tidak ditemukan" page />}
                  title="Alarm tidak ditemukan"
                  description={`Alarm #${selectedId} tidak ada di daftar aktif maupun 100 riwayat terakhir.`}
                  actions={<Button size="md" label="Kembali ke daftar alarm" variant="secondary" onClick={onClose} />}
                />
              ) : (
                <ListSkeleton rows={4} label="Memuat detail alarm" />
              )}
            </div>
          ) : (
            // Detail terisi otomatis selama daftar memuat alarm; kosong hanya saat daftar kosong atau masih memuat
            <div className="flex flex-1 flex-col items-center justify-center gap-1 px-6 py-12 text-center">
              <p className="text-title font-title text-fg">Belum ada alarm terpilih</p>
              <p className="max-w-80 text-secondary text-muted">Garis waktu, perangkat terdampak, dan aksi alarm tampil di sini. Pindah dengan j dan k atau panah.</p>
            </div>
          )}
        </section>
      </Card>
    </div>
  )
}
