// Alarm sebagai panel terbelah: kiri daftar alarm (akar penyebab diikuti alarm terdampak), kanan detail alarm terpilih
// (perangkat, garis waktu, catatan, dampak, aksi). Seleksi hidup di URL: /alarm/:id.
import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { ArrowRight, MapPin, MessageSquare, Send } from '../icons'
import { alarmAction, type Alarm } from '../alarms'
import { usePending } from '../pending'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { useDataStore } from '../dataStore'
import { Panel } from '../components/Panel'
import { ListRow, Meta } from '../components/Row'
import { Notice } from '../components/Notice'
import { ListSkeleton, SplitEmpty, SplitOption, SplitPane } from '../components/SplitPane'
import { toast } from '../toast'
import { PageHeader } from '../components/PageHeader'
import { devicePath, navigate, onLinkClick } from '../router'
import { useSplitNav } from '../splitNav'
import { FMT, alarmStatusTone, dur, orderAlarms } from '../alarmView'
import { alarmKindLabel } from '../labels'
import { EmptyFigure } from '../components/EmptyFigure'
import { usePhone } from '../shell/phone'
import { cn } from '../ui/cn'
import { Button, EmptyState, StatusDot, TextInput, type StatusDotVariant } from '../ui'

// Titik status (L7/H9): penyebab utama yang terbuka merah, alarm terdampak (anak dari penyebab lain) kuning,
// ditangani dan diredam tenang. Warna selalu didampingi label teks yang sama untuk pembaca layar.
const openChild = (a: Alarm) => a.state === 'open' && !a.suppressed && !!a.parent
const dotOf = (a: Alarm) => (a.state === 'open' && !a.suppressed ? (a.parent ? 'warning' : 'error') : 'neutral')
const dotLabel = (a: Alarm) => (openChild(a) ? 'Terdampak' : alarmStatusTone(a).label)
const statusText = (a: Alarm) => `${dotLabel(a)}${a.ack_by ? ` oleh ${a.ack_by}` : ''}`


function AlarmDetail({ alarm: a, all, edit, now, search, onDone, onManageMaint }: {
  alarm: Alarm
  all: readonly Alarm[]
  edit: boolean
  now: number
  search: string
  onDone: () => void
  onManageMaint: () => void
}) {
  const data = useDataStore((s) => s.data)
  const [noting, setNoting] = useState(false)
  const [draft, setDraft] = useState('')
  const pend = usePending((s) => s.ops.find((o) => o.target === `alarm:${a.id}`))
  const phone = usePhone()
  const root = useRef<HTMLDivElement>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  // Ponsel: detail menggantikan daftar, jadi fokus pindah ke judulnya (desktop j/k tetap di daftar)
  useEffect(() => {
    if (!phone) return
    const h = root.current?.querySelector<HTMLElement>('h2')
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
  }, [phone])

  const st = alarmStatusTone(a)
  const name = a.name || a.device
  const kids = useMemo(() => all.filter((x) => isKid(x, a)), [all, a])
  const parent = a.parent ? all.find((x) => x.id === a.parent) : undefined
  const open = a.state !== 'resolved'
  const feature = data?.devices.features.find((f) => f.properties.id === a.device)?.properties
  const where = feature && data ? (() => {
    const b = data.buildings.find((x) => x.id === feature.building)
    const f = b?.floors.find((x) => x.level === feature.level)
    return b ? `${b.name.trim()} ${f?.name.trim() ?? ''}`.trim() : '-'
  })() : '-'

  // Tampil seketika; kegagalan muncul sebagai pesan di bawah dan toast dari alarms.ts
  const failed = pend?.status === 'failed' ? pend.error : undefined

  const highlight = () => {
    if (!data) return
    const imp = impactOf(buildGraph(data.devices, data.links), data.devices, [a.device])
    useAnalysis.getState().setImpactId(a.device)
    useAnalysis.getState().set({ kind: 'impact', devices: [a.device, ...imp.affected], links: imp.lostLinks, source: a.device })
    navigate('/digital-twin')
  }

  const steps: { key: string; label: string; at?: number; tone: StatusDotVariant }[] = [
    { key: 'open', label: 'Alarm dibuka', at: a.opened, tone: 'error' },
    ...(a.escalations > 0 ? [{ key: 'esc', label: `Dieskalasi ke Telegram ${a.escalations}×`, tone: 'warning' as const }] : []),
    ...(a.ack_at || a.state === 'ack' ? [{ key: 'ack', label: a.ack_by ? `Ditangani oleh ${a.ack_by}` : 'Ditangani', at: a.ack_at ?? undefined, tone: 'info' as const }] : []),
    a.resolved_at
      ? { key: 'done', label: 'Selesai, perangkat kembali normal', at: a.resolved_at, tone: 'success' }
      : { key: 'now', label: `Masih berjalan ${dur(now - a.opened)}`, tone: 'neutral' },
  ]

  const noteForm = (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        alarmAction(a.id, 'note', { note: draft })
        setNoting(false)
        toast.success('Catatan alarm disimpan.')
        onDone()
      }}
    >
      <TextInput
        size="sm"
        label={`Catatan alarm ${name}`}
        isLabelHidden
        hasAutoFocus
        value={draft}
        onChange={(v) => setDraft(v.slice(0, 500))}
        placeholder="Tulis catatan penanganan (maks. 500 karakter)"
      />
      <div className="flex gap-2">
        {/* Aksen tetap satu di panel (Akui); simpan catatan = sekunder, batal = teks */}
        <Button size="sm" label="Simpan" variant="secondary" type="submit" />
        <Button size="sm" label="Batal" variant="ghost" onClick={() => setNoting(false)} />
      </div>
    </form>
  )

  return (
    <div ref={root} data-pending={pend?.status} className="flex w-full max-w-240 flex-col gap-4 px-split py-4 sm:py-6">
      <PageHeader
        as="h2"
        size="detail"
        title={name}
        badge={
          <span className="inline-flex items-center gap-2 text-muted text-caption">
            <StatusDot variant={dotOf(a)} label={st.label} />
            {st.label}
          </span>
        }
        subtitle={`Alarm #${a.id} · ${alarmKindLabel(a.kind)}`}
        actions={
          <>
            {kids.length > 0 && open && (
              <Button size="sm" label="Sorot dampak" variant="ghost" icon={<MapPin aria-hidden="true" className="w-4 h-4 shrink-0" />} onClick={highlight} />
            )}
            <Button size="sm" label="Buka perangkat" variant="ghost" endContent={<ArrowRight aria-hidden="true" className="w-4 h-4 shrink-0" />} onClick={() => navigate(devicePath(a.device))} />
          </>
        }
      />

      {failed && <Notice status="error" title="Aksi alarm gagal" description={failed} />}

      {!!a.suppressed && open && (
        <Notice
          status="warning"
          title="Diredam oleh jendela pemeliharaan"
          description="Notifikasi Telegram tidak dikirim selama window aktif."
          action={<Button size="sm" label="Kelola window" variant="secondary" onClick={onManageMaint} />}
        />
      )}

      {/* Aksi mengubah alarm (Akui, catatan) satu baris dua kolom; navigasi keluar (Sorot dampak, Buka perangkat) di kepala sebagai ghost, jadi tidak ada tombol yatim di ponsel. */}
      {edit && open && (a.state === 'open' || !noting) && (
        <div ref={actionsRef} className="grid grid-cols-2 gap-2 sm:flex">
          {a.state === 'open' && (
            // Satu-satunya aksen di panel: aksi utama alarm. Tombolnya hilang sesudah diakui: fokus pindah ke aksi berikutnya, bukan <body>
            <Button size="sm" label="Akui" variant="primary" onClick={() => {
              alarmAction(a.id, 'ack'); toast.success(`Alarm ${name} ditangani.`); onDone()
              requestAnimationFrame(() => (actionsRef.current ?? root.current)?.querySelector<HTMLElement>('button')?.focus())
            }} />
          )}
          {!noting && (
            <Button
              size="sm"
              label={a.note ? 'Ubah catatan' : 'Tambah catatan'}
              variant="secondary"
              icon={<MessageSquare aria-hidden="true" className="w-4 h-4 shrink-0" />}
              onClick={() => { setNoting(true); setDraft(a.note ?? '') }}
            />
          )}
        </div>
      )}

      {/* Durasi sebagai subjudul: kepala semua panel detail satu struktur (judul + subjudul, jarak 4px) */}
      <Panel title="Garis waktu" subtitle={`Durasi ${dur((a.resolved_at ?? now) - a.opened)}`}>
        {/* Rel garis rambut lewat pusat titik: tiap langkah menggambar separuh atas (::after) dan separuh bawah (::before) */}
        <ol className="flex flex-col">
          {steps.map((s, i) => (
            <li
              key={s.key}
              className={cn('relative grid min-h-9 items-center gap-x-3 py-2 before:absolute before:top-1/2 before:bottom-0 before:left-2 before:w-px before:-translate-x-1/2 before:bg-hairline after:absolute after:top-0 after:left-2 after:h-1/2 after:w-px after:-translate-x-1/2 after:bg-hairline', i === 0 && 'after:hidden', i === steps.length - 1 && 'before:hidden')}
              style={{ gridTemplateColumns: '1rem minmax(0,1fr) auto' }}
            >
              <span className="relative z-1 flex justify-center"><StatusDot variant={s.tone} label={s.label} /></span>
              <span className="min-w-0 text-fg text-body">{s.label}</span>
              {s.at !== undefined
                ? <time dateTime={new Date(s.at).toISOString()} className="tabular-nums whitespace-nowrap text-muted text-caption">{FMT(s.at)}</time>
                : <span aria-hidden="true" />}
            </li>
          ))}
        </ol>
      </Panel>

      {(a.note || noting) && (
        <Panel title="Catatan">
          {noting ? noteForm : <p className="wrap-break-word text-fg text-body">{a.note}</p>}
        </Panel>
      )}

      {(parent || kids.length > 0) && (
        <Panel
          title={parent ? 'Akibat alarm lain' : 'Perangkat terdampak'}
          subtitle={parent ? 'Alarm ini muncul karena perangkat di atasnya mati.' : `${kids.length} perangkat kehilangan jalur karena ${name}.`}
        >
          <ul className={cn('nm-divide-rule', 'flex flex-col')}>
            {(parent ? [parent] : kids).map((x) => (
              <li key={x.id}>
                <ListRow
                  as="a"
                  href={`/alarm/${x.id}${search}`}
                  onClick={(e: MouseEvent<HTMLAnchorElement>) => onLinkClick(e)}
                  className="-mx-2 min-h-11 rounded-ctl px-2 py-2 transition-colors duration-fast ease-out hover:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                  lead={<StatusDot variant={dotOf(x)} label={dotLabel(x)} />}
                  title={x.name || x.device}
                  meta={<Meta wrapNarrow items={[statusText(x), FMT(x.opened)]} />}
                  trail={<span className="text-muted text-caption">{dur((x.resolved_at ?? now) - x.opened)}</span>}
                />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Perangkat">
        <dl className={cn('nm-divide-rule', 'flex flex-col')}>
          {([
            ['Nama', name],
            ['IP', feature?.ip ? <span key="ip" className="font-mono">{feature.ip}</span> : 'Tanpa IP'],
            ['Lokasi', where],
            ['Jenis gangguan', alarmKindLabel(a.kind)],
          ] as const).map(([k, v]) => (
            <div key={k} className="grid gap-x-3 py-3 first:pt-0 last:pb-0" style={{ gridTemplateColumns: 'minmax(0,9rem) minmax(0,1fr)' }}>
              <dt className="text-muted text-body">{k}</dt>
              <dd className="min-w-0 wrap-break-word text-fg text-body">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  )
}

// Anak alarm terbuka = yang masih terbuka; alarm lama yang sudah selesai tetap membawa parent, tapi tidak lagi terdampak sekarang.
// Alarm induk yang sudah selesai (riwayat) menampilkan semua anaknya saat itu.
const isKid = (x: Alarm, p: Alarm) => x.parent === p.id && (p.resolved_at != null || x.resolved_at == null)

export function AlarmSplit({ rows, all, selectedId, edit, now, search, listHeader, listState, empty, loaded, listKey, scrollKey, onDone, onManageMaint, onClose }: {
  rows: readonly Alarm[] // daftar tab ini setelah filter
  all: readonly Alarm[] // aktif + riwayat, untuk mencari induk dan anak
  selectedId: number | null
  edit: boolean
  now: number
  search: string
  listHeader: ReactNode
  listState: ReactNode | null // memuat / galat: menggantikan daftar
  empty: ReactNode // daftar kosong
  loaded: boolean // data cukup untuk menyimpulkan alarm terpilih memang tidak ada
  listKey?: string // berganti saat filter berganti: daftar dipasang ulang dan memudar masuk
  scrollKey?: string // berganti saat filter atau pencarian berganti: daftar digulir ke atas
  onDone: () => void
  onManageMaint: () => void
  onClose: () => void
}) {
  const ordered = useMemo(() => orderAlarms(rows), [rows])
  const ids = useMemo(() => ordered.map((r) => String(r.alarm.id)), [ordered])
  const ops = usePending((s) => s.ops)
  const selected = selectedId === null ? undefined : all.find((a) => a.id === selectedId)
  const detailRef = useRef<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const hrefOf = (id: string) => `/alarm/${id}${search}`
  const nav = useSplitNav({
    ids,
    selectedId: selectedId === null ? null : String(selectedId),
    onSelect: (id) => navigate(hrefOf(id), { replace: true }),
    onOpen: (id) => navigate(hrefOf(id)),
    onClear: onClose,
    listRef,
    detailRef,
  })

  // Urutan berubah (mis. sesudah Akui): baris terpilih tetap terlihat di daftar
  useEffect(() => {
    if (selectedId === null) return
    listRef.current?.querySelector<HTMLElement>(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [ids, selectedId])

  const list = listState ?? (ordered.length === 0 ? <div className="fade-in px-split py-3">{empty}</div> : (
    // fade-in: daftar memudar masuk saat menggantikan kerangka atau saat filter berganti (key)
    <div key={listKey} ref={listRef} role="listbox" aria-label="Daftar alarm" onKeyDown={nav.onKeyDown} className="fade-in @container">
      {ordered.map(({ alarm: a, child }, i) => {
        const id = String(a.id)
        const n = all.filter((x) => isKid(x, a)).length
        const open = a.state === 'open' && !a.suppressed
        const lastChild = child && !ordered[i + 1]?.child
        const parent = child ? all.find((x) => x.id === a.parent) : undefined
        // H8: kanal notifikasi sebagai ikon dengan tooltip, bukan teks "3× Telegr…" yang terpotong
        const tg = a.escalations > 0 ? `Dikirim ke Telegram ${a.escalations} kali` : ''
        const impact = [
          n > 0 && `${n} terdampak`,
          tg && (
            <span key="tg" title={tg} className="inline-flex items-center gap-1">
              <Send aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span aria-hidden="true">{a.escalations}</span>
              <span className="sr-only">{tg}</span>
            </span>
          ),
        ]
        const lastImpact = tg || (n > 0 ? `${n} terdampak` : '')
        return (
          <SplitOption
            key={id}
            id={id}
            href={hrefOf(id)}
            selected={a.id === selectedId}
            tabbable={id === nav.tabbableId}
            pending={ops.find((o) => o.target === `alarm:${a.id}`)?.status}
            tree={child ? (lastChild ? 'last' : 'mid') : undefined}
            twoLine
            lead={child ? 'calc(1.75rem + 20px)' : '1.75rem'} // titik 1rem + jarak 0,75rem; anak masuk 20px
          >
            {/* Anatomi D4 dengan satu beda: durasi hanya di baris judul, meta membentang di bawahnya supaya "3× Telegram" tidak terpotong */}
            <span className="grid items-center gap-x-3" style={{ gridTemplateColumns: '1rem minmax(0,1fr) auto' }}>
              <span className="row-span-3 flex items-center self-center"><StatusDot variant={dotOf(a)} label={dotLabel(a)} /></span>
              <span className={cn('text-body min-w-0 wrap-anywhere text-fg', open && !child && 'font-title')}>{a.name || a.device}</span>
              <span className="tabular-nums whitespace-nowrap text-muted text-caption">{dur((a.resolved_at ?? now) - a.opened)}</span>
              {/* Daftar < 36rem (kolom split, ponsel): meta dua baris, status · waktu lalu dampak · eskalasi; daftar lebar: satu baris */}
              <span className="col-span-2 flex min-w-0 flex-col flex-wrap @xl:flex-row">
                <Meta className="min-w-0 tabular-nums" items={[statusText(a), FMT(a.opened)]} />
                {lastImpact && (
                  <span className="flex min-w-0 items-center">
                    <span aria-hidden="true" className="mx-1 hidden shrink-0 text-subtle text-caption @xl:inline">·</span>
                    <Meta className="tabular-nums" items={impact} lastTitle={lastImpact} />
                  </span>
                )}
              </span>
              {child && <span className="sr-only">terdampak oleh {parent ? parent.name || parent.device : 'alarm induk'}</span>}
              {a.note && <span className="col-span-2 min-w-0 wrap-anywhere text-muted text-caption">{a.note}</span>}
            </span>
          </SplitOption>
        )
      })}
    </div>
  ))

  return (
    <SplitPane
      listKey={scrollKey}
      listLabel="Daftar alarm"
      detailLabel="Detail alarm"
      listHeader={listHeader}
      list={list}
      detailRef={detailRef}
      detailKey={selectedId === null ? '' : String(selectedId)}
      showDetail={selectedId !== null}
      onBack={onClose}
      backLabel="Daftar alarm"
      detail={
        selected ? (
          <AlarmDetail key={selected.id} alarm={selected} all={all} edit={edit} now={now} search={search} onDone={onDone} onManageMaint={onManageMaint} />
        ) : selectedId !== null ? (
          <div className="w-full max-w-240 px-split py-4 sm:py-6">
            {loaded ? (
              <EmptyState icon={<EmptyFigure name="Query" label="Query: alarm tidak ditemukan" page />}
                title="Alarm tidak ditemukan"
                description={`Alarm #${selectedId} tidak ada di daftar aktif maupun 100 riwayat terakhir.`}
                actions={<Button size="md" label="Kembali ke daftar alarm" variant="secondary" onClick={onClose} />}
              />
            ) : (
              <ListSkeleton rows={4} label="Memuat detail alarm" />
            )}
          </div>
        ) : (
          <SplitEmpty
            figure="Relay"
            label="Relay: belum ada alarm dipilih"
            title="Pilih alarm"
            description="Pilih alarm di daftar untuk melihat garis waktu, perangkat terdampak, dan aksinya."
          />
        )
      }
    />
  )
}
