// Alarm sebagai daftar + detail. Desktop (lg+): dua kartu, daftar 400 px kiri dan detail kanan, masing-masing bergulir sendiri.
// Di bawah lg daftar dan detail bergantian (detail menggantikan daftar, aksi menempel di bawah). Seleksi hidup di URL: /alarm/:id.
// Alarm turunan (anak, berstatus Terputus) digabung ke penyebabnya: ringkasan di baris induk, dibuka saat induk atau anaknya terpilih.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronDown, ChevronRight, MapPin, MoreHorizontal, Network, SquareTerminal } from '../icons'
import { alarmAction, refreshAlarms, type Alarm } from '../alarms'
import { useMe } from '../collab'
import { authed } from '../live'
import { usePending } from '../pending'
import { EmptyFigure } from '../components/EmptyFigure'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { useDataStore } from '../dataStore'
import { Notice } from '../components/Notice'
import { toast } from '../toast'
import { devicePath, navigate, onLinkClick } from '../router'
import { PhoneBack } from '../shell/Shell'
import { useSplitNav, useWide } from '../splitNav'
import { alarmStatusTone, orderAlarms } from '../alarmView'
import { alarmKindLabel } from '../labels'
import { Button, Card, DropdownMenu, EmptyState, Heading, Skeleton, StatusDot, TextInput, type MenuItem, type StatusDotVariant } from '../ui'
import { cn } from '../ui/cn'
import { FRAME, LEVEL_LABEL, LINK, alarmTitle, dayOrTime, dur, isKid, kidNoun, levelOf, shortDur, stamp, useDevicePlaces, when, whenZ, type DevicePlace } from './alarmFormat'
import { DisconnectedRing, LevelTag, useDetailFade } from './alarmParts'

// Titik baris: penyebab terbuka sesuai tingkat (Kritis merah, Peringatan kuning); alarm terdampak (anak) kuning, selesai hijau.
// Warna selalu didampingi label teks yang sama untuk pembaca layar.
const dotOf = (a: Alarm): StatusDotVariant => {
  if (a.state === 'resolved') return 'success'
  if (a.parent) return 'warning'
  return levelOf(a) === 'kritis' ? 'error' : 'warning'
}
const dotLabel = (a: Alarm) => {
  if (a.parent && a.state !== 'resolved') return 'Terdampak'
  const st = alarmStatusTone(a).label
  return a.state === 'resolved' ? st : `${LEVEL_LABEL[levelOf(a)]}, ${st}`
}

type Place = (id: string) => DevicePlace

const FOCUS_RING = 'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive'

const ROW_WIDTHS: readonly (readonly [string, string])[] = [
  ['w-28', 'w-44'],
  ['w-32', 'w-52'],
  ['w-24', 'w-40'],
  ['w-28', 'w-36'],
  ['w-24', 'w-44'],
  ['w-28', 'w-36'],
  ['w-24', 'w-40'],
  ['w-28', 'w-36'],
]

// Kerangka baris daftar alarm: grid, padding, titik status, dan tinggi baris (60 + garis) menyamai AlarmRow di desktop maupun ponsel.
export function AlarmListSkeleton({ rows = 8, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => {
        const [titleW, metaW] = ROW_WIDTHS[i % ROW_WIDTHS.length]
        return (
          <div
            key={i}
            className={cn('grid w-full gap-x-3 border-b border-line py-3 pr-4 pl-5 max-lg:px-0', i === rows - 1 && 'lg:border-b-0')}
            style={{ gridTemplateColumns: '0.5rem minmax(0,1fr) auto' }}
          >
            <span className="flex h-5 items-center">
              <Skeleton width={8} height={8} index={i} />
            </span>
            <span className="flex h-5 min-w-0 items-center">
              <Skeleton index={i} className={cn('h-4 max-w-full', titleW)} />
            </span>
            <span className="flex h-5 items-center">
              <Skeleton index={i} className="h-3 w-10" />
            </span>
            <span className="col-start-2 col-end-4 flex h-4 min-w-0 items-center">
              <Skeleton index={i} className={cn('h-3 max-w-full', metaW)} />
            </span>
          </div>
        )
      })}
      <span className="sr-only">{label}</span>
    </div>
  )
}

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
  const meta = [p.place || alarmKindLabel(a.kind), done ? `lama ${shortDur((a.resolved_at ?? now) - a.opened)}` : ''].filter(Boolean).join(', ')
  const ack = a.ack_by ? <><span className="font-emphasis text-fg">{a.ack_by}</span> mengakui</> : null
  return (
    <div data-pending={pending(a.id)} className={cn('border-b border-line transition-colors duration-fast ease-out', last && 'lg:border-b-0', selected ? 'bg-surface-selected' : 'hover:bg-surface-subtle')}>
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
        <span className="min-w-0 text-body font-emphasis text-fg wrap-anywhere">{alarmTitle(a)}</span>
        <span className="flex h-5 items-center gap-2 text-caption text-fg-subtle tabular-nums whitespace-nowrap">
          {done ? dayOrTime(a.resolved_at ?? a.opened, now) : shortDur(now - a.opened)}
        </span>
        <span className="col-start-2 col-end-4 min-w-0 text-caption text-fg-muted tabular-nums wrap-anywhere">{meta}</span>
        {ack && <span className="col-start-2 col-end-4 mt-2 rounded-control bg-surface-subtle px-3 py-1 text-caption text-fg-muted wrap-anywhere">{ack}</span>}
        {kids.length > 0 && (
          <span className="col-start-2 col-end-4 mt-2 flex min-w-0 items-center gap-2 text-caption text-fg-muted">
            {expanded
              ? <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />
              : <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />}
            <DisconnectedRing />
            <span className="min-w-0"><span className="font-emphasis text-fg">{kidNoun(kids, placeOf)} terputus</span>, digabung ke alarm ini</span>
          </span>
        )}
      </a>
      {expanded && kids.length > 0 && (
        <div role="group" aria-label={`Terdampak oleh ${a.name || a.device}`} className="mr-4 mb-3 ml-12 border-l border-line-strong pl-2">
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
                className={cn('flex min-h-7 items-center gap-2 rounded-control px-2 text-caption transition-colors duration-fast ease-out coarse:min-h-11', FOCUS_RING, k.id === selectedId ? 'bg-surface-selected' : 'hover:bg-surface-subtle')}
              >
                <DisconnectedRing />
                <span className="shrink-0 tabular-nums text-fg">{k.name || k.device}</span>
                <span className="min-w-0 truncate text-fg-subtle">{placeOf(k.device).device?.room}</span>
                <span className="ml-auto shrink-0 text-caption text-fg-subtle">{k.state === 'resolved' ? 'Pulih' : 'Terputus'}</span>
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
      <span className="flex w-4 shrink-0 justify-center text-fg-subtle">{lead}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-caption leading-4 font-emphasis text-fg">{title}</span>
        {sub && <span className="block truncate text-caption leading-4 text-fg-subtle tabular-nums slashed-zero">{sub}</span>}
      </span>
      <span className="shrink-0 text-caption text-fg-muted">{trail}</span>
    </>
  )
  const cls = cn('flex min-h-10 items-center gap-3 border-b border-line last:border-b-0 coarse:min-h-11', className)
  return href
    ? <a href={href} onClick={(e: MouseEvent<HTMLAnchorElement>) => onLinkClick(e)} className={cn(cls, 'hover:bg-surface-subtle', FOCUS_RING)}>{body}</a>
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
    <div className={cn('min-w-0 border-line px-4 py-3 lg:px-6', FACT_CELL[at])}>
      <dt className="text-caption text-fg-muted">{label}</dt>
      <dd className={cn('mt-1 text-body tabular-nums wrap-break-word', none ? 'font-body text-fg-subtle' : 'font-emphasis text-fg')}>{value}</dd>
    </div>
  )
}

type AlarmExt = Alarm & { note?: string | null; note_by?: string | null; note_at?: number | null }

function AlarmDetail({ alarm: a, all, edit, now, search, placeOf, onDone, onBack }: {
  alarm: AlarmExt
  all: readonly Alarm[]
  edit: boolean
  now: number
  search: string
  placeOf: Place
  onDone: () => void
  onBack: () => void
}) {
  const data = useDataStore((s) => s.data)
  const admin = useMe((s) => s.role) === 'admin'
  const pend = usePending((s) => s.ops.find((o) => o.target === `alarm:${a.id}`))
  const root = useRef<HTMLDivElement>(null)
  const [noteInput, setNoteInput] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [savedNote, setSavedNote] = useState<string | null>(a.note ?? null)
  const [savedNoteBy, setSavedNoteBy] = useState<string | null>(a.note_by ?? null)
  const [savedNoteAt, setSavedNoteAt] = useState<number | null>(a.note_at ?? null)

  useEffect(() => {
    setSavedNote(a.note ?? null)
    setSavedNoteBy(a.note_by ?? null)
    setSavedNoteAt(a.note_at ?? null)
    setNoteInput('')
  }, [a.id, a.note, a.note_by, a.note_at])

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
  const openDiagnosis = () => navigate(`${devicePath(a.device)}?tab=konsol`)
  const submitNote = async (e: FormEvent) => {
    e.preventDefault()
    const note = noteInput.trim()
    if (!note || savingNote) return
    setSavingNote(true)
    try {
      const r = authed(await fetch(`/api/alarms/${a.id}/note`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ note }),
      }))
      const j = (await r.json().catch(() => null)) as { note?: string | null; note_by?: string | null; note_at?: number | null; error?: string } | null
      if (!r.ok) {
        toast.error(j?.error ? `Gagal menyimpan catatan: ${j.error}` : `Gagal menyimpan catatan (HTTP ${r.status}).`)
        return
      }
      setSavedNote(j?.note ?? note)
      setSavedNoteBy(j?.note_by ?? null)
      setSavedNoteAt(j?.note_at ?? Date.now())
      setNoteInput('')
      toast.success('Catatan alarm disimpan.')
      void refreshAlarms()
      onDone()
    } catch {
      toast.error('Server tidak merespons saat menyimpan catatan.')
    } finally {
      setSavingNote(false)
    }
  }

  const more: MenuItem[] = [
    { id: 'device', label: 'Buka perangkat', onClick: () => navigate(devicePath(a.device)) },
    ...(admin ? [{ id: 'diagnosis', label: 'Diagnosis', onClick: openDiagnosis }] : []),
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
    ...(a.ack_at || a.state === 'ack' ? [{ key: 'ack', label: a.ack_by ? `Diakui oleh ${a.ack_by}` : 'Diakui', at: a.ack_at ?? undefined, tone: 'info' as const }] : []),
    a.resolved_at
      ? { key: 'done', label: 'Selesai, perangkat kembali normal', at: a.resolved_at, tone: 'success' }
      : { key: 'now', label: `Masih berjalan ${dur(now - a.opened)}`, tone: 'neutral' },
  ]

  const cause = parent ?? (kids.length > 0 ? a : undefined)
  const causePlace = cause ? placeOf(cause.device) : p
  const impactTitle = kids.length || parent ? 'Terdampak' : 'Perangkat'
  // HP (mockup detail 390): "AP terdampak" tanpa baris penyebab bila penyebabnya alarm ini sendiri
  const kidType = kids.length && !parent ? kidNoun(kids, placeOf).replace(/^\S+\s/, '') : ''
  const phoneImpactTitle = kidType ? `${kidType[0].toUpperCase()}${kidType.slice(1)} terdampak` : impactTitle
  const selfCause = !!cause && cause.id === a.id

  return (
    <div ref={root} data-pending={pend?.status} className="flex min-h-full flex-col @container">
      {/* HP: bilah kembali menggantikan header aplikasi (mockup alarm-detail-light-390), aksi lain di kanannya */}
      <PhoneBack label="Alarm" href={`/alarm${search}`} onBack={onBack} actions={moreMenu('ghost')} />

      <div className="flex flex-col gap-4 py-4 @2xl:flex-row @2xl:items-start @2xl:gap-6 lg:px-6 lg:py-5">
        <div className="min-w-0 flex-1">
          <div className="flex min-h-5 flex-wrap items-center gap-2 text-caption text-fg-subtle tabular-nums">
            {a.parent
              ? <span className="inline-flex h-5 items-center gap-1 rounded-badge bg-surface-subtle px-2 text-caption font-emphasis text-fg-muted"><DisconnectedRing />Terputus</span>
              : <LevelTag level={level} />}
            <span>#{a.id},</span>
            <span className="lg:hidden">{dur(span)}</span>
            <span className="max-lg:hidden">{p.place || alarmKindLabel(a.kind)}</span>
          </div>
          <Heading level={2} size="detail" className="mt-2 wrap-break-word max-lg:text-heading">{alarmTitle(a)}</Heading>
          <p className="mt-1 text-body text-fg-muted wrap-break-word"><span className="lg:hidden">{p.place ? `${p.place}. ` : ''}</span>{describe}</p>
        </div>
        <div data-actions className="flex shrink-0 items-center gap-2 max-lg:hidden">
          {admin && <Button size="md" variant="secondary" label="Diagnosis" icon={<SquareTerminal aria-hidden="true" className="size-4 shrink-0" />} onClick={openDiagnosis} />}
          <Button size="md" variant="secondary" label="Lihat di twin" icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onClick={toTwin} />
          {canAck && <Button size="md" variant="primary" label="Confirm" icon={<Check aria-hidden="true" className="size-4 shrink-0" />} onClick={ackNow} />}
          {moreMenu('secondary')}
        </div>
      </div>

      {failed && (
        <div className="flex flex-col gap-2 pb-4 lg:px-6">
          <Notice status="error" title="Aksi alarm gagal" description={failed} />
        </div>
      )}

      <dl className="grid grid-cols-2 border-y border-line lg:grid-cols-4">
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
            <h3 className="flex h-6 items-center text-body font-emphasis text-fg">Garis waktu</h3>
            <ol className="mt-2 flex flex-col">
              {steps.map((s, i) => (
                // Kolom jam tetap 6rem (96 px) agar titik & teks garis waktu tidak bergeser antar alarm hari ini vs tanggal lama
                <li key={s.key} className="grid gap-x-2 py-1" style={{ gridTemplateColumns: '6rem 1rem minmax(0,1fr)' }}>
                  {s.at !== undefined
                    ? <time dateTime={new Date(s.at).toISOString()} className="text-caption leading-5 text-fg-subtle tabular-nums slashed-zero whitespace-nowrap">{stamp(s.at, now)}</time>
                    : <span aria-hidden="true" />}
                  {/* Rel garis rambut dari titik ke titik berikutnya; langkah terakhir tanpa rel */}
                  <span className={cn('relative flex justify-center', i < steps.length - 1 && 'after:absolute after:top-3 after:-bottom-4 after:left-1/2 after:w-px after:bg-line')}>
                    <span className="relative z-1 flex h-5 items-center"><StatusDot variant={s.tone} label={s.label} /></span>
                  </span>
                  <span className="text-caption leading-5 text-fg">
                    <span className={cn(s.strong && 'font-emphasis')}>{s.label}</span>
                    {s.src && <span className="text-caption leading-5 text-fg-subtle">, {s.src}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </section>
          <section aria-label="Catatan resolusi dan handover" className="min-w-0 flex flex-col gap-3">
            <h3 className="flex h-6 items-center text-body font-emphasis text-fg">Catatan resolusi / handover</h3>
            {savedNote ? (
              <div className="rounded-panel border border-line bg-surface-subtle px-4 py-3 text-body text-fg">
                <p className="m-0 wrap-anywhere">{savedNote}</p>
                {(savedNoteBy || savedNoteAt) && (
                  <p className="m-0 mt-1 text-caption text-fg-muted tabular-nums">
                    {[savedNoteBy ? `Oleh ${savedNoteBy}` : '', savedNoteAt ? whenZ(savedNoteAt, now) : ''].filter(Boolean).join(', ')}
                  </p>
                )}
              </div>
            ) : (
              <p className="m-0 text-caption text-fg-muted">Belum ada catatan handover atau resolusi.</p>
            )}
            {edit && (
              <form onSubmit={(e) => void submitNote(e)} className="flex flex-wrap items-end gap-2">
                <div className="min-w-0 flex-1 basis-56">
                  <TextInput
                    size="sm"
                    label="Catatan handover"
                    isLabelHidden
                    placeholder="Tulis catatan resolusi atau handover shift"
                    value={noteInput}
                    onChange={setNoteInput}
                  />
                </div>
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  label="Simpan catatan"
                  isLoading={savingNote}
                  isDisabled={!noteInput.trim() || savingNote}
                />
              </form>
            )}
          </section>
        </div>
        <section aria-label={impactTitle} className="min-w-0 @2xl:border-l @2xl:border-line @2xl:px-5 @2xl:py-4">
          <div className="flex h-6 items-center justify-between gap-2">
            <h3 className="text-body font-emphasis text-fg"><span className="max-lg:hidden">{impactTitle}</span><span className="lg:hidden">{phoneImpactTitle}</span></h3>
            <button type="button" onClick={toTwin} className={cn(LINK, 'max-lg:hidden')}>Di twin <ArrowRight aria-hidden="true" className="size-4 shrink-0" /></button>
          </div>
          <div className="mt-2 flex flex-col">
            <ImpactRow
              className={selfCause ? 'max-lg:hidden' : undefined}
              lead={<Network aria-hidden="true" className="size-4" />}
              title={cause ? cause.name || cause.device : name}
              sub={[causePlace.device?.room, causePlace.device?.ip].filter(Boolean).join(', ')}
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
                  sub={[kp.device?.room, kp.device?.ip].filter(Boolean).join(', ')}
                  trail={k.state === 'resolved' ? 'Pulih' : 'Terputus'}
                  href={k.id === a.id ? undefined : `/alarm/${k.id}${search}`}
                />
              )
            })}
          </div>
          {repeats.length > 0 && (
            <p className="mt-4 rounded-control bg-surface-subtle px-3 py-2 text-caption text-fg-muted">
              {name} {alarmKindLabel(a.kind).toLowerCase()} <span className="font-emphasis text-fg">{repeats.length + 1} kali</span> dalam 30 hari. Terakhir {dayOrTime(repeats[0].opened, now)}, {dur((repeats[0].resolved_at ?? now) - repeats[0].opened)}.
            </p>
          )}
        </section>
      </div>

      {/* HP: aksi menempel di bawah */}
      <div className="sticky bottom-0 z-10 flex flex-wrap gap-2 border-t border-line bg-canvas py-3 lg:hidden">
        {admin && <Button size="md" variant="secondary" label="Diagnosis" icon={<SquareTerminal aria-hidden="true" className="size-4 shrink-0" />} onClick={openDiagnosis} className="flex-1" />}
        <Button size="md" variant="secondary" label="Lihat di twin" icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onClick={toTwin} className="flex-1" />
        {canAck && <Button size="md" variant="primary" label="Confirm" icon={<Check aria-hidden="true" className="size-4 shrink-0" />} onClick={ackNow} className="flex-1" />}
      </div>
    </div>
  )
}

function AlarmDetailSkeleton({ label, search, onBack }: { label: string; search?: string; onBack?: () => void }) {
  const facts: (keyof typeof FACT_CELL)[] = ['opened', 'span', 'impact', 'handled', 'repeat']
  return (
    <div role="status" aria-label={label} className="flex min-h-full flex-col @container">
      {onBack && <PhoneBack label="Alarm" href={`/alarm${search ?? ''}`} onBack={onBack} />}

      <div className="flex flex-col gap-4 py-4 @2xl:flex-row @2xl:items-start @2xl:gap-6 lg:px-6 lg:py-5">
        <div className="min-w-0 flex-1">
          <div className="flex min-h-5 flex-wrap items-center gap-2">
            <Skeleton radius={1} className="h-5 w-16" />
            <Skeleton className="h-3 w-8" />
          </div>
          <div className="mt-2 hidden h-4 items-center lg:flex">
            <Skeleton className="h-3 w-32 max-w-full" />
          </div>
          <div className="mt-2 flex h-8 items-center">
            <Skeleton radius={1} className="h-6 w-48 max-w-full" />
          </div>
          <div className="mt-1 flex flex-col">
            <span className="flex h-5 items-center"><Skeleton className="h-3 w-64 max-w-full" /></span>
            <span className="flex h-5 items-center"><Skeleton className="h-3 w-44 max-w-full" /></span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 max-lg:hidden">
          <Skeleton className="h-10 w-28 rounded-pill" />
          <Skeleton className="h-10 w-32 rounded-pill" />
          <Skeleton className="h-10 w-28 rounded-pill" />
          <Skeleton className="size-10 rounded-pill" />
        </div>
      </div>

      <div className="grid grid-cols-2 border-y border-line lg:grid-cols-4">
        {facts.map((at, i) => (
          <div key={at} className={cn('min-w-0 border-line px-4 py-3 lg:px-6', FACT_CELL[at])}>
            <div className="flex h-4 items-center"><Skeleton index={i} className="h-3 w-16" /></div>
            <div className="mt-1 flex h-5 items-center"><Skeleton index={i} className="h-4 w-24 max-w-full" /></div>
          </div>
        ))}
      </div>

      <div className="flex flex-1 flex-col gap-6 py-4 @2xl:grid @2xl:gap-0 @2xl:py-0" style={{ gridTemplateColumns: 'minmax(0,1fr) 15.5rem' }}>
        <div className="flex min-w-0 flex-col gap-6 @2xl:px-6 @2xl:py-4">
          <div className="min-w-0">
            <div className="flex h-6 items-center"><Skeleton className="h-4 w-28" /></div>
            <div className="mt-2 flex flex-col">
              {['w-52', 'w-60', 'w-36'].map((w, i) => (
                <div key={i} className="grid gap-x-2 py-1" style={{ gridTemplateColumns: '6rem 1rem minmax(0,1fr)' }}>
                  <span className="flex h-5 items-center">{i < 2 && <Skeleton index={i} className="h-3 w-16" />}</span>
                  <span className="flex h-5 items-center justify-center"><Skeleton width={8} height={8} index={i} /></span>
                  <span className="flex h-5 min-w-0 items-center"><Skeleton index={i} className={cn('h-3 max-w-full', w)} /></span>
                </div>
              ))}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex h-6 items-center"><Skeleton className="h-4 w-48" /></div>
            <div className="flex h-4 items-center"><Skeleton className="h-3 w-56 max-w-full" /></div>
            <div className="flex flex-wrap items-end gap-2">
              <Skeleton className="h-8 flex-1 basis-56 rounded-pill" />
              <Skeleton className="h-8 w-28 rounded-pill" />
            </div>
          </div>
        </div>
        <div className="min-w-0 @2xl:border-l @2xl:border-line @2xl:px-5 @2xl:py-4">
          <div className="flex h-6 items-center justify-between gap-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-16 max-lg:hidden" />
          </div>
          <div className="mt-2 flex flex-col">
            {[0, 1].map((i) => (
              <div key={i} className="flex min-h-10 items-center gap-3 border-b border-line last:border-b-0 coarse:min-h-11">
                <Skeleton width={12} height={12} index={i} className="shrink-0" />
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Skeleton index={i} className="h-3 w-20" />
                  <Skeleton index={i} className="h-3 w-28 max-w-full" />
                </div>
                <Skeleton index={i} className="h-3 w-14 shrink-0" />
              </div>
            ))}
          </div>
        </div>
      </div>

      {onBack && (
        <div className="sticky bottom-0 z-10 flex gap-2 border-t border-line bg-canvas py-3 lg:hidden">
          <Skeleton className="h-10 flex-1 rounded-pill" />
          <Skeleton className="h-10 flex-1 rounded-pill" />
        </div>
      )}

      <span className="sr-only">{label}</span>
    </div>
  )
}

export function AlarmSplit({ rows, all, selectedId, edit, now, search, listHeader, listFooter, listState, empty, loaded, loading, scrollKey, sortByLevel, onDone, onClose }: {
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
  loading?: boolean // daftar sedang memuat awal: panel detail ikut menampilkan kerangka agar tidak berkedip kosong
  scrollKey?: string // berganti saat filter atau pencarian berganti: daftar digulir ke atas
  sortByLevel?: boolean // tab Aktif: urut menurut urgensi (Kritis dulu, lalu urutan orderAlarms)
  onDone: () => void
  onClose: () => void
}) {
  const placeOf = useDevicePlaces()
  // Induk + anaknya (anak hanya yang ikut daftar ini). Urutan dasar dari orderAlarms; tab Aktif menaruh Kritis di atas.
  const groups = useMemo(() => {
    const out: { alarm: Alarm; kids: Alarm[] }[] = []
    for (const r of orderAlarms(rows)) {
      if (r.child && out.length) out[out.length - 1].kids.push(r.alarm)
      else out.push({ alarm: r.alarm, kids: [] })
    }
    if (!sortByLevel) return out
    const rank = (a: Alarm) => (levelOf(a) === 'kritis' ? 0 : 1)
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
  useDetailFade(detailRef, shownId)
  useDetailFade(scrollRef, listState ? null : 'daftar') // ganti tab dengan alarm terpilih memasang ulang daftar tanpa transisi tab

  const list = listState ?? (groups.length === 0 ? <div className="fade-in px-5 py-6 max-lg:px-0">{empty}</div> : (
    // Filter dan data live hanya menukar baris (tanpa pasang ulang); kerangka ke daftar dianimasikan SkeletonHandoff
    <div ref={listRef} role="listbox" aria-label="Daftar alarm" onKeyDown={nav.onKeyDown}>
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
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line pr-2 pl-5 text-caption text-fg-muted max-lg:hidden">{listHeader}</div>
          <div ref={scrollRef} className="relative border-line max-lg:border-t lg:min-h-0 lg:flex-1 nm-toast-pad lg:overflow-y-auto lg:overscroll-contain scroll-stable">{list}</div>
          {listFooter && <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-t border-line px-5 text-caption text-fg-muted tabular-nums max-lg:hidden">{listFooter}</div>}
        </section>
      </Card>
      <Card padding={0} className={cn('flex min-h-0 min-w-0 flex-1 flex-col', FRAME, !showDetail && 'max-lg:hidden')}>
        <section
          ref={detailRef}
          tabIndex={-1}
          aria-label="Detail alarm"
          className="relative flex min-h-0 flex-1 flex-col focus:outline-none nm-toast-pad lg:overflow-y-auto lg:overscroll-contain scroll-stable"
        >
          {selected ? (
            <AlarmDetail key={selected.id} alarm={selected} all={all} edit={edit} now={now} search={search} placeOf={placeOf} onDone={onDone} onBack={onClose} />
          ) : selectedId !== null ? (
            loaded ? (
              <div className="px-6 py-6 max-lg:px-0">
                <EmptyState
                  icon={<EmptyFigure name="Query" label="Query: alarm tidak ditemukan" page />}
                  title="Alarm tidak ditemukan"
                  description={`Alarm #${selectedId} tidak ada di daftar aktif maupun 100 riwayat terakhir.`}
                  actions={<Button size="md" label="Kembali ke daftar alarm" variant="secondary" onClick={onClose} />}
                />
              </div>
            ) : (
              <AlarmDetailSkeleton label="Memuat detail alarm" search={search} onBack={onClose} />
            )
          ) : loading ? (
            <AlarmDetailSkeleton label="Memuat detail alarm" />
          ) : (
            // Detail terisi otomatis selama daftar memuat alarm; kosong hanya saat daftar kosong atau gagal memuat
            <div className="flex flex-1 flex-col items-center justify-center gap-1 px-6 py-12 text-center">
              <p className="text-body font-emphasis text-fg">Belum ada alarm terpilih</p>
              <p className="max-w-80 text-body text-fg-muted">Garis waktu, perangkat terdampak, dan aksi alarm tampil di sini. Pindah dengan j dan k atau panah.</p>
            </div>
          )}
        </section>
      </Card>
    </div>
  )
}
