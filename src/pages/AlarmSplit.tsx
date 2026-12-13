// Alarm sebagai panel terbelah: kiri daftar alarm (akar penyebab diikuti alarm terdampak), kanan detail alarm terpilih
// (perangkat, garis waktu, catatan, dampak, aksi). Seleksi hidup di URL: /alarm/:id.
import { useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { ArrowRight, MapPin, MessageSquare, Send } from '../icons'
import { alarmAction, type Alarm } from '../alarms'
import { usePending } from '../pending'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { useDataStore } from '../dataStore'
import { Panel } from '../components/Panel'
import { ListRow, Meta } from '../components/Row'
import type { Tone } from '../formwork/styles'
import { Button } from '@astryxdesign/core/Button'
import { Banner } from '@astryxdesign/core/Banner'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { TextInput } from '@astryxdesign/core/TextInput'
import { ListSkeleton, SplitEmpty, SplitOption, SplitPane } from '../components/SplitPane'
import { toast } from '../toast'
import { cx } from '../ui'
import { PageHeader } from '../components/PageHeader'
import { devicePath, navigate, onLinkClick } from '../router'
import { useSplitNav } from '../splitNav'
import { FMT, alarmStatusTone, dur, orderAlarms } from '../alarmView'
import { alarmKindLabel } from '../labels'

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

  const st = alarmStatusTone(a)
  const name = a.name || a.device
  const kids = useMemo(() => all.filter((x) => x.parent === a.id), [all, a.id])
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

  const steps: { key: string; label: string; at?: number; tone: Tone }[] = [
    { key: 'open', label: 'Alarm dibuka', at: a.opened, tone: 'error' },
    ...(a.escalations > 0 ? [{ key: 'esc', label: `Dieskalasi ke Telegram ${a.escalations}×`, tone: 'warning' as const }] : []),
    ...(a.ack_at || a.state === 'ack' ? [{ key: 'ack', label: `Ditangani oleh ${a.ack_by ?? '-'}`, at: a.ack_at ?? undefined, tone: 'accent' as const }] : []),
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
        label={`Catatan alarm ${name}`}
        isLabelHidden
        hasAutoFocus
        value={draft}
        onChange={(v) => setDraft(v.slice(0, 500))}
        placeholder="Tulis catatan penanganan (maks. 500 karakter)"
      />
      <div className="flex gap-2">
        <Button label="Simpan" variant="primary" type="submit" />
        <Button label="Batal" variant="secondary" onClick={() => setNoting(false)} />
      </div>
    </form>
  )

  return (
    <div data-pending={pend?.status} className="mx-auto flex w-full max-w-[960px] flex-col gap-4 p-4 sm:p-6">
      <PageHeader
        as="h2"
        title={name}
        badge={
          <span className="inline-flex items-center gap-2 text-caption text-(--color-muted)">
            <StatusDot variant={dotOf(a)} label={st.label} />
            {st.label}
          </span>
        }
        subtitle={`Alarm #${a.id} · ${alarmKindLabel(a.kind)}`}
      />

      {failed && <Banner status="error" title="Aksi alarm gagal" description={failed} />}

      {!!a.suppressed && open && (
        <Banner
          status="warning"
          title="Diredam oleh window maintenance"
          description="Notifikasi Telegram tidak dikirim selama window aktif."
          endContent={<Button label="Kelola window" variant="secondary" onClick={onManageMaint} />}
        />
      )}

      {/* Satu baris aksi yang membungkus: utama dulu, navigasi keluar terakhir. Di bawah sm tombol mengisi barisnya dan tautan keluar turun ke barisnya sendiri, jadi tidak ada tombol yatim. */}
      <div className="flex flex-wrap items-center gap-2 max-sm:[&>button]:grow">
        {edit && a.state === 'open' && (
          // Satu-satunya aksen di panel: aksi utama alarm
          <Button label="Tangani" variant="primary" onClick={() => { alarmAction(a.id, 'ack'); toast.success(`Alarm ${name} ditangani.`); onDone() }} />
        )}
        {edit && open && !noting && (
          <Button
            label={a.note ? 'Ubah catatan' : 'Tambah catatan'}
            variant="secondary"
            icon={<MessageSquare aria-hidden="true" className="size-4 shrink-0" />}
            onClick={() => { setNoting(true); setDraft(a.note ?? '') }}
          />
        )}
        {kids.length > 0 && open && (
          <Button label="Sorot dampak" variant="secondary" icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onClick={highlight} />
        )}
        {/* -ms-3 = padding tombol ghost: teks segaris dengan tepi isi saat tautan memulai baris */}
        <span className="flex first:-ms-3 max-sm:-ms-3 max-sm:basis-full">
          <Button label="Buka perangkat" variant="ghost" endContent={<ArrowRight aria-hidden="true" className="size-4 shrink-0" />} onClick={() => navigate(devicePath(a.device))} />
        </span>
      </div>

      <Panel title="Garis waktu" meta={<span className="whitespace-nowrap text-caption tabular-nums text-(--color-muted)">Durasi {dur((a.resolved_at ?? now) - a.opened)}</span>}>
        {/* Rel garis rambut lewat pusat titik: tiap langkah menggambar separuh atas (::after) dan separuh bawah (::before) */}
        <ol className="flex flex-col">
          {steps.map((s) => (
            <li
              key={s.key}
              className="relative grid min-h-9 grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3 py-1.5 before:absolute before:top-1/2 before:bottom-0 before:left-[calc(0.5rem-var(--rule-w)/2)] before:w-(--rule-w) before:bg-(--color-hairline) after:absolute after:top-0 after:h-1/2 after:left-[calc(0.5rem-var(--rule-w)/2)] after:w-(--rule-w) after:bg-(--color-hairline) first:after:hidden last:before:hidden"
            >
              <span className="relative z-10 flex justify-center"><StatusDot variant={s.tone} label={s.label} /></span>
              <span className="min-w-0 text-body text-(--color-fg)">{s.label}</span>
              {s.at !== undefined
                ? <time dateTime={new Date(s.at).toISOString()} className="text-caption tabular-nums whitespace-nowrap text-(--color-muted)">{FMT(s.at)}</time>
                : <span aria-hidden="true" className="text-caption text-(--color-subtle)">–</span>}
            </li>
          ))}
        </ol>
      </Panel>

      {(a.note || noting) && (
        <Panel title="Catatan">
          {noting ? noteForm : <p className="text-body break-words text-(--color-fg)">{a.note}</p>}
        </Panel>
      )}

      {(parent || kids.length > 0) && (
        <Panel
          title={parent ? 'Akibat alarm lain' : 'Perangkat terdampak'}
          subtitle={parent ? 'Alarm ini muncul karena perangkat di atasnya mati.' : `${kids.length} perangkat kehilangan jalur karena ${name}.`}
        >
          <ul className="flex flex-col divide-rule">
            {(parent ? [parent] : kids).map((x) => (
              <li key={x.id}>
                <ListRow
                  as="a"
                  href={`/alarm/${x.id}${search}`}
                  onClick={(e: MouseEvent<HTMLAnchorElement>) => onLinkClick(e)}
                  className="-mx-2 min-h-11 rounded-ctl px-2 py-2 transition-[background-color] duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-accent)"
                  lead={<StatusDot variant={dotOf(x)} label={dotLabel(x)} />}
                  title={x.name || x.device}
                  meta={<Meta items={[statusText(x), FMT(x.opened)]} />}
                  trail={<span className="text-caption text-(--color-muted)">{dur((x.resolved_at ?? now) - x.opened)}</span>}
                />
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Perangkat">
        <dl className="flex flex-col divide-rule">
          {([
            ['Nama', name],
            ['IP', feature?.ip ? <span key="ip" className="font-mono">{feature.ip}</span> : 'Tanpa IP'],
            ['Lokasi', where],
            ['Jenis gangguan', alarmKindLabel(a.kind)],
          ] as const).map(([k, v]) => (
            <div key={k} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-x-3 py-2.5 first:pt-0 last:pb-0">
              <dt className="text-body text-(--color-muted)">{k}</dt>
              <dd className="min-w-0 break-words text-body text-(--color-fg)">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  )
}

export function AlarmSplit({ rows, all, selectedId, edit, now, search, listHeader, listState, empty, loaded, listKey, onDone, onManageMaint, onClose }: {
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

  const list = listState ?? (ordered.length === 0 ? <div className="fade-in px-(--split-x) py-3">{empty}</div> : (
    // fade-in: daftar memudar masuk saat menggantikan kerangka atau saat filter berganti (key)
    <div key={listKey} ref={listRef} role="listbox" aria-label="Daftar alarm" onKeyDown={nav.onKeyDown} className="@container fade-in">
      {ordered.map(({ alarm: a, child }, i) => {
        const id = String(a.id)
        const n = all.filter((x) => x.parent === a.id).length
        const open = a.state === 'open' && !a.suppressed
        const lastChild = child && !ordered[i + 1]?.child
        const parent = child ? all.find((x) => x.id === a.parent) : undefined
        // H8: kanal notifikasi sebagai ikon dengan tooltip, bukan teks "3× Telegr…" yang terpotong
        const tg = a.escalations > 0 ? `Dikirim ke Telegram ${a.escalations} kali` : ''
        const impact = [
          n > 0 && `${n} terdampak`,
          tg && (
            <span key="tg" title={tg} className="inline-flex items-center gap-1">
              <Send aria-hidden="true" className="size-3.5 shrink-0" />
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
          >
            {/* Anatomi D4 dengan satu beda: durasi hanya di baris judul, meta membentang di bawahnya supaya "3× Telegram" tidak terpotong */}
            <span className="grid grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-3">
              <span className="row-span-3 flex items-center self-center"><StatusDot variant={dotOf(a)} label={dotLabel(a)} /></span>
              <span className={cx('truncate text-body text-(--color-fg)', open && !child && 'font-title')} title={a.name || a.device}>{a.name || a.device}</span>
              <span className="text-caption tabular-nums whitespace-nowrap text-(--color-muted)">{dur((a.resolved_at ?? now) - a.opened)}</span>
              {/* Daftar < 24rem (1024px, ponsel): meta dua baris, status · waktu lalu dampak · eskalasi; daftar lebar: satu baris */}
              <span className="col-span-2 flex min-w-0 flex-col @sm:flex-row">
                <Meta className="tabular-nums @sm:shrink-0" items={[statusText(a), FMT(a.opened)]} />
                {lastImpact && (
                  <>
                    <span aria-hidden="true" className="mx-1.5 hidden shrink-0 text-caption text-(--color-subtle) @sm:inline">·</span>
                    <Meta className="tabular-nums" items={impact} lastTitle={lastImpact} />
                  </>
                )}
              </span>
              {child && <span className="sr-only">terdampak oleh {parent ? parent.name || parent.device : 'alarm induk'}</span>}
              {a.note && <span className="col-span-2 truncate text-caption text-(--color-muted)" title={a.note}>{a.note}</span>}
            </span>
          </SplitOption>
        )
      })}
    </div>
  ))

  return (
    <SplitPane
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
          <div className="mx-auto w-full max-w-[960px] p-4 sm:p-6">
            {loaded ? (
              <EmptyState
                title="Alarm tidak ditemukan"
                description={`Alarm #${selectedId} tidak ada di daftar aktif maupun 100 riwayat terakhir.`}
                actions={<Button label="Kembali ke daftar alarm" variant="secondary" onClick={onClose} />}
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
