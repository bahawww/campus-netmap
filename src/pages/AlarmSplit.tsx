// Alarm sebagai panel terbelah: kiri daftar alarm (akar penyebab diikuti alarm terdampak), kanan detail alarm terpilih
// (perangkat, garis waktu, catatan, dampak, aksi). Seleksi hidup di URL: /alarm/:id.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { MapPin, MessageSquare } from '../icons'
import { alarmAction, type Alarm } from '../alarms'
import { usePending } from '../pending'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { useDataStore } from '../dataStore'
import { Panel } from '../components/Panel'
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList'
import type { Tone } from '../formwork/styles'
import { Button } from '@astryxdesign/core/Button'
import { Banner } from '@astryxdesign/core/Banner'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { TextInput } from '@astryxdesign/core/TextInput'
import { ListSkeleton, SplitOption, SplitPane } from '../components/SplitPane'
import { toast } from '../toast'
import { cx } from '../ui'
import { PageHeader } from '../components/PageHeader'
import { devicePath, navigate, onLinkClick } from '../router'
import { useSplitNav } from '../splitNav'
import { FMT, alarmStatusTone, dur, orderAlarms } from '../alarmView'

// Titik status: hanya alarm terbuka yang merah (severity lewat titik, tanpa garis kiri); ditangani dan diredam tenang
const dotOf = (a: Alarm) => (a.state === 'open' && !a.suppressed ? 'error' : 'neutral')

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
    ...(a.escalations > 0 ? [{ key: 'esc', label: `Dieskalasi ke Telegram ${a.escalations}x`, tone: 'warning' as const }] : []),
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
        subtitle={`Alarm #${a.id}, ${a.kind}`}
        actions={<Button label="Buka perangkat" variant="secondary" onClick={() => navigate(devicePath(a.device))} />}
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

      {((edit && open) || (kids.length > 0 && open)) && (
        <div className="flex flex-wrap items-center gap-2">
          {edit && a.state === 'open' && (
            // Satu-satunya aksen di panel: aksi utama alarm
            <Button label="Tangani" variant="primary" onClick={() => { alarmAction(a.id, 'ack'); toast.success(`Alarm ${name} ditangani.`); onDone() }} />
          )}
          {edit && !noting && (
            <Button
              label={a.note ? 'Ubah catatan' : 'Tambah catatan'}
              variant="secondary"
              icon={<MessageSquare aria-hidden="true" className="size-4 shrink-0" />}
              onClick={() => { setNoting(true); setDraft(a.note ?? '') }}
            />
          )}
          {kids.length > 0 && open && (
            <Button label="Sorot dampak di peta" variant="secondary" icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onClick={highlight} />
          )}
        </div>
      )}

      <Panel title="Garis waktu" meta={<span className="tabular-nums">Durasi {dur((a.resolved_at ?? now) - a.opened)}</span>}>
        <ol className="flex flex-col">
          {steps.map((s) => (
            <li key={s.key} className="relative flex items-baseline justify-between gap-3 border-l border-(--color-border-strong) pb-4 pl-4 last:border-l-transparent last:pb-0">
              <span className="absolute top-1.5 -left-[4.5px]"><StatusDot variant={s.tone} label={s.label} /></span>
              <span className="min-w-0 text-body text-(--color-fg)">{s.label}</span>
              {s.at !== undefined && (
                <time dateTime={new Date(s.at).toISOString()} className="shrink-0 text-caption tabular-nums text-(--color-muted)">{FMT(s.at)}</time>
              )}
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
          <ul className="flex flex-col">
            {(parent ? [parent] : kids).map((x) => {
              const xs = alarmStatusTone(x)
              return (
                <li key={x.id}>
                  <a
                    href={`/alarm/${x.id}${search}`}
                    onClick={(e) => onLinkClick(e)}
                    className="flex min-h-11 items-center justify-between gap-3 border-b border-(--color-border) py-2 text-body text-(--color-fg) last:border-b-0 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent)"
                  >
                    <span className="min-w-0 truncate">{x.name || x.device}</span>
                    <span className="inline-flex shrink-0 items-center gap-2 text-caption text-(--color-muted)">
                      <StatusDot variant={dotOf(x)} label={xs.label} />
                      {xs.label}
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        </Panel>
      )}

      <Panel title="Perangkat">
        <MetadataList label={{ position: 'start', width: '9rem' }}>
          <MetadataListItem label="Nama">{name}</MetadataListItem>
          <MetadataListItem label="IP"><span className="font-mono">{feature?.ip || 'tanpa IP'}</span></MetadataListItem>
          <MetadataListItem label="Lokasi">{where}</MetadataListItem>
          <MetadataListItem label="Jenis gangguan">{a.kind}</MetadataListItem>
        </MetadataList>
      </Panel>
    </div>
  )
}

export function AlarmSplit({ rows, all, selectedId, edit, now, search, listHeader, listState, empty, loaded, onDone, onManageMaint, onClose }: {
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

  const list = listState ?? (ordered.length === 0 ? <div className="p-3">{empty}</div> : (
    <div ref={listRef} role="listbox" aria-label="Daftar alarm" onKeyDown={nav.onKeyDown}>
      {ordered.map(({ alarm: a, child }) => {
        const st = alarmStatusTone(a)
        const id = String(a.id)
        const n = all.filter((x) => x.parent === a.id).length
        const open = a.state === 'open' && !a.suppressed
        return (
          <SplitOption
            key={id}
            id={id}
            href={hrefOf(id)}
            selected={a.id === selectedId}
            tabbable={id === nav.tabbableId}
            pending={ops.find((o) => o.target === `alarm:${a.id}`)?.status}
            className={child ? 'pl-6' : undefined}
          >
            <span className="flex items-center gap-2">
              <span className={cx('min-w-0 flex-1 truncate text-body text-(--color-fg)', open && !child && 'font-title')}>{a.name || a.device}</span>
              <span className="shrink-0 tabular-nums text-caption text-(--color-muted)">{dur((a.resolved_at ?? now) - a.opened)}</span>
            </span>
            <span className="mt-0.5 flex min-w-0 items-center gap-2 text-caption text-(--color-muted)">
              <StatusDot variant={dotOf(a)} label={st.label} />
              <span className="shrink-0">{st.label}{a.ack_by ? ` oleh ${a.ack_by}` : ''}</span>
              <time dateTime={new Date(a.opened).toISOString()} className="shrink-0 tabular-nums">{FMT(a.opened)}</time>
              {child && <span className="shrink-0">Terdampak</span>}
              {n > 0 && <span className="shrink-0">{n} terdampak</span>}
              {a.escalations > 0 && <span className="shrink-0">{a.escalations}x Telegram</span>}
            </span>
            {a.note && <span className="mt-1 block truncate text-caption text-(--color-muted)">{a.note}</span>}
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
          <div className="flex h-full items-center justify-center p-6">
            <div className="max-w-md">
              <EmptyState
                title="Pilih alarm"
                description="Pilih alarm di daftar untuk melihat garis waktu, perangkat terdampak, dan aksinya. Tekan J dan K atau tombol panah untuk berpindah."
              />
            </div>
          </div>
        )
      }
    />
  )
}
