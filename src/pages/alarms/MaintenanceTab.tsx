// Tab Maintenance halaman Alarm: daftar jendela maintenance dan form validasinya.
import { useRef, useState } from 'react'
import { Wrench } from '../../icons'
import { maintAction, useAlarms, type MaintWindow } from '../../alarms'
import { useDataStore } from '../../dataStore'
import { Card } from '../../formwork/ui'
import { Badge, Button, DataTable, EmptyState, ErrorState, Field, InlineConfirm, Input, Select, StatusBadge, toast, type DataColumn } from '../../components/ui'
import { FMT } from './format'

const MAX_MAINT_MS = 7 * 24 * 3_600_000

const SCOPE: Record<MaintWindow['scope'], string> = { device: 'Perangkat', building: 'Gedung', all: 'Semua' }

function toLocal(t: number) {
  const d = new Date(t - new Date(t).getTimezoneOffset() * 60_000)
  return d.toISOString().slice(0, 16)
}


interface MaintFormErrors {
  title?: string
  target?: string
  start?: string
  end?: string
}

function MaintForm() {
  const data = useDataStore((s) => s.data)
  const buildings = data?.buildings ?? []
  const devices = data?.devices.features ?? []

  const [f, setF] = useState(() => {
    const t = Math.floor(Date.now() / 60_000) * 60_000
    return { title: '', scope: 'building' as MaintWindow['scope'], target: '', start: toLocal(t), end: toLocal(t + 2 * 3_600_000) }
  })
  const [fieldErr, setFieldErr] = useState<MaintFormErrors>({})
  const [serverErr, setServerErr] = useState('')
  const [busy, setBusy] = useState(false)

  const opts = f.scope === 'building'
    ? buildings.map((b) => ({ id: b.id, name: b.name }))
    : f.scope === 'device'
      ? devices.map((d) => ({ id: d.properties.id, name: d.properties.name }))
      : []

  const validate = (): MaintFormErrors => {
    const errs: MaintFormErrors = {}
    const title = f.title.trim()
    if (!title) errs.title = 'Judul jadwal maintenance wajib diisi.'
    else if (title.length > 100) errs.title = 'Judul maksimal 100 karakter.'

    if (f.scope !== 'all' && !f.target) {
      errs.target = f.scope === 'building' ? 'Pilih gedung target terlebih dahulu.' : 'Pilih perangkat target terlebih dahulu.'
    }

    const startMs = new Date(f.start).getTime()
    const endMs = new Date(f.end).getTime()
    if (!Number.isFinite(startMs)) errs.start = 'Waktu mulai tidak valid.'
    if (!Number.isFinite(endMs)) {
      errs.end = 'Waktu selesai tidak valid.'
    } else if (Number.isFinite(startMs)) {
      if (endMs <= startMs) errs.end = 'Waktu selesai harus setelah waktu mulai.'
      else if (endMs - startMs > MAX_MAINT_MS) errs.end = 'Durasi maintenance maksimal 7 hari.'
      else if (endMs <= Date.now()) errs.end = 'Waktu selesai sudah lewat.'
    }
    return errs
  }

  const submit = async () => {
    setServerErr('')
    const errs = validate()
    setFieldErr(errs)
    if (Object.keys(errs).length > 0) return

    setBusy(true)
    try {
      const e = await maintAction({
        create: {
          title: f.title.trim(),
          scope: f.scope,
          target: f.scope === 'all' ? null : f.target,
          start: new Date(f.start).getTime(),
          end: new Date(f.end).getTime(),
        },
      })
      if (e) {
        setServerErr(e)
      } else {
        setF((prev) => ({ ...prev, title: '' }))
        setFieldErr({})
        toast.success('Jadwal maintenance berhasil dibuat.')
      }
    } catch {
      setServerErr('Gagal menyimpan jadwal maintenance. Periksa koneksi lalu coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {serverErr && <ErrorState title="Jadwal ditolak server" description={serverErr} />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Field label="Judul" required error={fieldErr.title} className="lg:col-span-2">
          <Input
            maxLength={100}
            value={f.title}
            invalid={!!fieldErr.title}
            placeholder="mis. Ganti UPS gedung A"
            className="max-sm:text-base"
            onChange={(e) => {
              setF({ ...f, title: e.target.value })
              if (fieldErr.title) setFieldErr((p) => ({ ...p, title: undefined }))
            }}
          />
        </Field>

        <Field label="Cakupan" required>
          <Select
            value={f.scope}
            className="max-sm:text-base"
            onChange={(e) => {
              setF({ ...f, scope: e.target.value as MaintWindow['scope'], target: '' })
              setFieldErr((p) => ({ ...p, target: undefined }))
            }}
          >
            {Object.entries(SCOPE).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </Select>
        </Field>

        {f.scope !== 'all' && (
          <Field label="Target" required error={fieldErr.target}>
            <Select
              value={f.target}
              invalid={!!fieldErr.target}
              className="max-sm:text-base"
              onChange={(e) => {
                setF({ ...f, target: e.target.value })
                if (fieldErr.target) setFieldErr((p) => ({ ...p, target: undefined }))
              }}
            >
              <option value="">{f.scope === 'building' ? 'Pilih gedung' : 'Pilih perangkat'}</option>
              {opts.map((o) => (
                <option key={o.id} value={o.id}>{o.name || o.id}</option>
              ))}
            </Select>
          </Field>
        )}

        <Field label="Mulai" required error={fieldErr.start}>
          <Input
            type="datetime-local"
            value={f.start}
            invalid={!!fieldErr.start}
            className="max-sm:text-base"
            onChange={(e) => {
              setF({ ...f, start: e.target.value })
              if (fieldErr.start || fieldErr.end) setFieldErr((p) => ({ ...p, start: undefined, end: undefined }))
            }}
          />
        </Field>

        <Field label="Selesai" required error={fieldErr.end}>
          <Input
            type="datetime-local"
            value={f.end}
            invalid={!!fieldErr.end}
            className="max-sm:text-base"
            onChange={(e) => {
              setF({ ...f, end: e.target.value })
              if (fieldErr.end) setFieldErr((p) => ({ ...p, end: undefined }))
            }}
          />
        </Field>
      </div>

      <div className="flex items-center justify-end">
        <Button type="submit" variant="primary" loading={busy} className="max-sm:min-h-11 max-sm:w-full">
          Jadwalkan
        </Button>
      </div>
    </form>
  )
}

export function MaintenanceTab({ edit, now }: { edit: boolean; now: number }) {
  const windows = useAlarms((s) => s.windows)
  const data = useDataStore((s) => s.data)
  const buildings = data?.buildings ?? []
  const devices = data?.devices.features ?? []
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState<Set<number>>(() => new Set())
  const busyRef = useRef<Set<number>>(new Set())

  const remove = async (w: MaintWindow) => {
    if (busyRef.current.has(w.id)) return
    busyRef.current.add(w.id)
    setBusy(new Set(busyRef.current))
    try {
      const e = await maintAction({ remove: w.id })
      setErr(e ?? '')
      if (!e) toast.success(`Window "${w.title}" dihapus.`)
    } catch {
      setErr('Gagal menghapus jadwal maintenance.')
    } finally {
      busyRef.current.delete(w.id)
      setBusy(new Set(busyRef.current))
    }
  }

  const targetName = (w: MaintWindow) => {
    if (w.scope === 'all') return 'Semua perangkat'
    if (w.scope === 'building') return buildings.find((b) => b.id === w.target)?.name ?? w.target ?? '-'
    return devices.find((d) => d.properties.id === w.target)?.properties.name ?? w.target ?? '-'
  }

  const columns: DataColumn<MaintWindow>[] = [
    { key: 'title', header: 'Judul', cell: (w) => <span className="font-title">{w.title}</span> },
    {
      key: 'scope',
      header: 'Cakupan',
      cell: (w) => (
        <span>
          <span className="text-(--color-muted)">{SCOPE[w.scope]}</span>
          {w.scope !== 'all' && <span className="text-(--color-fg)">: {targetName(w)}</span>}
        </span>
      ),
    },
    {
      key: 'start',
      header: 'Mulai',
      muted: true,
      cell: (w) => <time dateTime={new Date(w.start).toISOString()} className="text-caption font-mono tabular-nums">{FMT.format(w.start)}</time>,
    },
    {
      key: 'end',
      header: 'Selesai',
      muted: true,
      cell: (w) => <time dateTime={new Date(w.end).toISOString()} className="text-caption font-mono tabular-nums">{FMT.format(w.end)}</time>,
    },
    {
      key: 'status',
      header: 'Status',
      cell: (w) =>
        w.start <= now
          ? <StatusBadge status="maintenance" label="Aktif" compact />
          : <Badge tone="neutral" size="sm">Terjadwal</Badge>,
    },
    { key: 'by', header: 'Oleh', muted: true, cell: (w) => w.created_by ?? '-' },
    ...(edit
      ? [
          {
            key: 'action',
            header: <span className="sr-only">Aksi</span>,
            align: 'right' as const,
            cell: (w: MaintWindow) => (
              <InlineConfirm
                size="sm"
                variant="danger"
                loading={busy.has(w.id)}
                label="Hapus"
                question={`Hapus window "${w.title}"?`}
                body="Alarm perangkat yang tercakup tidak lagi diredam dan notifikasi Telegram aktif kembali."
                confirmText="Hapus"
                danger
                className="ml-auto max-w-xs"
                onConfirm={() => void remove(w)}
              />
            ),
          },
        ]
      : []),
  ]

  const activeCount = windows.filter((w) => w.start <= now).length
  const scheduledCount = windows.length - activeCount

  return (
    <div className="flex flex-col gap-4">
      <Card variant="plain"
        title="Jadwal maintenance"
        subtitle="Selama window aktif, alarm perangkat yang tercakup diredam dan notifikasi Telegram tidak dikirim"
        meta={<span className="tabular-nums">{activeCount} aktif, {scheduledCount} terjadwal</span>}
      >
        {err && <ErrorState title="Gagal memperbarui maintenance" description={err} />}
        <DataTable
          caption="Tabel jadwal maintenance"
          columns={columns}
          rows={windows}
          rowKey={(w) => String(w.id)}
          empty={
            <EmptyState
              compact
              icon={<Wrench aria-hidden="true" className="size-4" />}
              title="Tidak ada maintenance"
              description="Window aktif dan terjadwal muncul di sini."
            />
          }
          mobileCard={(w) => (
            <div className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-body font-title text-(--color-fg)">{w.title}</div>
                  <div className="text-caption text-(--color-muted)">
                    {SCOPE[w.scope]}{w.scope !== 'all' ? `: ${targetName(w)}` : ''}
                  </div>
                </div>
                {w.start <= now
                  ? <StatusBadge status="maintenance" label="Aktif" compact />
                  : <Badge tone="neutral" size="sm">Terjadwal</Badge>}
              </div>
              <div className="flex flex-wrap justify-between gap-2 text-caption tabular-nums text-(--color-muted)">
                <span>Mulai: {FMT.format(w.start)}</span>
                <span>Selesai: {FMT.format(w.end)}</span>
              </div>
              {edit && (
                <div className="pt-1">
                  <InlineConfirm
                    variant="danger"
                    loading={busy.has(w.id)}
                    triggerClassName="min-h-11 w-full"
                    label="Hapus window"
                    question={`Hapus window "${w.title}"?`}
                    body="Alarm perangkat yang tercakup tidak lagi diredam dan notifikasi Telegram aktif kembali."
                    confirmText="Hapus"
                    danger
                    onConfirm={() => void remove(w)}
                  />
                </div>
              )}
            </div>
          )}
        />
      </Card>

      {edit && (
        <Card variant="plain" title="Buat window" subtitle="Durasi maksimal 7 hari">
          <MaintForm />
        </Card>
      )}
    </div>
  )
}
