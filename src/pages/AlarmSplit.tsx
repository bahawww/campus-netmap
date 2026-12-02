// Alarm sebagai panel terbelah: kiri daftar alarm (akar penyebab diikuti alarm terdampak), kanan detail alarm terpilih
// (perangkat, garis waktu, catatan, dampak, aksi). Seleksi hidup di URL: /alarm/:id.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { MapPin, MessageSquare } from '../icons'
import { alarmAction, type Alarm } from '../alarms'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { useDataStore } from '../dataStore'
import { Dot, Card, InfoRow } from '../formwork/ui'
import type { Tone } from '../formwork/styles'
import { Badge, Button, EmptyState, ErrorState, Input, ListSkeleton, SplitOption, SplitPane, StatusBadge, buttonCls, toast } from '../components/ui'
import { cx } from '../components/ui/cx'
import { PageHeader } from '../components/ui/PageHeader'
import { devicePath, navigate, onLinkClick } from '../router'
import { useSplitNav } from '../splitNav'
import { FMT, alarmStatusTone, dur, orderAlarms } from '../alarmView'

const ruleOf = (a: Alarm) =>
  a.suppressed && a.state !== 'resolved' ? 'border-l-(--color-neutral)' : a.state === 'open' ? 'border-l-(--color-error)' : a.state === 'ack' ? 'border-l-(--color-accent)' : ''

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
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)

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

  const run = async (op: () => Promise<string | null>, okMsg: string, closeNote = false) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      const e = await op()
      setErr(e ?? '')
      if (!e) {
        if (closeNote) setNoting(false)
        toast.success(okMsg)
        onDone()
      }
    } catch {
      setErr('Gagal mengirim aksi alarm. Periksa koneksi lalu coba lagi.')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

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
        void run(() => alarmAction(a.id, 'note', { note: draft }), 'Catatan alarm disimpan.', true)
      }}
    >
      <Input
        autoFocus
        maxLength={500}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Tulis catatan penanganan (maks. 500 karakter)"
        aria-label={`Catatan alarm ${name}`}
        className="max-sm:text-base"
      />
      <div className="flex gap-2">
        <Button type="submit" variant="primary" loading={busy}>Simpan</Button>
        <Button type="button" variant="secondary" disabled={busy} onClick={() => setNoting(false)}>Batal</Button>
      </div>
    </form>
  )

  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-4 p-4 sm:p-6">
      <PageHeader
        as="h2"
        title={name}
        badge={<StatusBadge status={st.status} label={st.label} />}
        subtitle={`Alarm #${a.id}, ${a.kind}`}
        actions={
          <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'md' })}>
            Buka perangkat
          </a>
        }
      />

      {err && <ErrorState title="Aksi alarm gagal" description={err} />}

      {!!a.suppressed && open && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-(--color-warning)/40 bg-(--color-surface-warning) px-4 py-3 text-body text-(--color-fg)">
          <span>Diredam oleh window maintenance: notifikasi Telegram tidak dikirim selama window aktif.</span>
          <Button size="sm" variant="secondary" onClick={onManageMaint}>Kelola window</Button>
        </div>
      )}

      {((edit && open) || (kids.length > 0 && open)) && (
        <div className="flex flex-wrap items-center gap-2">
          {edit && a.state === 'open' && (
            <Button variant="primary" loading={busy} onClick={() => void run(() => alarmAction(a.id, 'ack'), `Alarm ${name} ditangani.`)}>
              Tangani (Ack)
            </Button>
          )}
          {edit && !noting && (
            <Button
              variant="secondary"
              disabled={busy}
              icon={<MessageSquare aria-hidden="true" className="size-4 shrink-0" />}
              onClick={() => { setNoting(true); setDraft(a.note ?? ''); setErr('') }}
            >
              {a.note ? 'Ubah catatan' : 'Tambah catatan'}
            </Button>
          )}
          {kids.length > 0 && open && (
            <Button variant="secondary" icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onClick={highlight}>
              Sorot dampak di peta
            </Button>
          )}
        </div>
      )}

      <Card variant="plain" title="Garis waktu" meta={<span className="tabular-nums">Durasi {dur((a.resolved_at ?? now) - a.opened)}</span>}>
        <ol className="flex flex-col">
          {steps.map((s) => (
            <li key={s.key} className="relative flex items-baseline justify-between gap-3 border-l border-(--color-border-strong) pb-4 pl-4 last:border-l-transparent last:pb-0">
              <span className="absolute top-1.5 -left-[4.5px]"><Dot tone={s.tone} /></span>
              <span className="min-w-0 text-body text-(--color-fg)">{s.label}</span>
              {s.at !== undefined && (
                <time dateTime={new Date(s.at).toISOString()} className="shrink-0 text-caption tabular-nums text-(--color-muted)">{FMT(s.at)}</time>
              )}
            </li>
          ))}
        </ol>
      </Card>

      {(a.note || noting) && (
        <Card variant="plain" title="Catatan">
          {noting ? noteForm : <p className="text-body break-words text-(--color-fg)">{a.note}</p>}
        </Card>
      )}

      {(parent || kids.length > 0) && (
        <Card
          variant="plain"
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
                    <StatusBadge status={xs.status} label={xs.label} compact />
                  </a>
                </li>
              )
            })}
          </ul>
        </Card>
      )}

      <Card variant="plain" title="Perangkat">
        <dl className="flex flex-col">
          <InfoRow k="Nama" v={name} />
          <InfoRow k="IP" v={feature?.ip || 'tanpa IP'} mono />
          <InfoRow k="Lokasi" v={where} />
          <InfoRow k="Jenis gangguan" v={a.kind} />
        </dl>
      </Card>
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
        return (
          <SplitOption key={id} id={id} href={hrefOf(id)} selected={a.id === selectedId} tabbable={id === nav.tabbableId} rule={ruleOf(a)} className={child ? 'pl-6' : undefined}>
            <span className="flex items-center gap-2">
              <span className={cx('min-w-0 flex-1 truncate text-body text-(--color-fg)', a.state === 'open' && !a.suppressed && !child && 'font-title')}>{a.name || a.device}</span>
              <StatusBadge status={st.status} label={st.label} compact />
            </span>
            <span className="mt-0.5 flex items-center justify-between gap-2 text-caption text-(--color-muted)">
              <span className="flex min-w-0 items-center gap-2">
                <time dateTime={new Date(a.opened).toISOString()} className="shrink-0 tabular-nums">{FMT(a.opened)}</time>
                {child && <Badge tone="neutral" size="sm">Terdampak</Badge>}
                {n > 0 && <Badge tone="neutral" size="sm">{n} terdampak</Badge>}
                {a.escalations > 0 && <Badge tone="error" size="sm">{a.escalations}x Telegram</Badge>}
              </span>
              <span className="shrink-0 tabular-nums">{dur((a.resolved_at ?? now) - a.opened)}</span>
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
                action={<Button variant="secondary" onClick={onClose}>Kembali ke daftar alarm</Button>}
              />
            ) : (
              <ListSkeleton rows={4} label="Memuat detail alarm" />
            )}
          </div>
        ) : (
          <div className="flex h-full items-center justify-center p-6">
            <EmptyState
              align="center"
              title="Pilih alarm"
              description="Pilih alarm di daftar untuk melihat garis waktu, perangkat terdampak, dan aksinya. Tekan J dan K atau tombol panah untuk berpindah."
              className="max-w-md"
            />
          </div>
        )
      }
    />
  )
}
