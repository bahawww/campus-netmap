// Alarm: perangkat DOWN membuka alarm, UP menutupnya otomatis (server/alarms.ts). Editor bisa acknowledge dan menambah catatan.
// Tab Maintenance: window yang meredam alarm (server/maintenance.ts); alarm suppressed tampil abu-abu dan tidak dihitung.
import { useEffect, useRef, useState } from 'react'
import { alarmAction, fetchAlarms, isOpen, maintAction, refreshAlarms, useAlarms, type Alarm, type AlarmState, type MaintWindow } from '../alarms'
import { useDataStore } from '../dataStore'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { canEdit, useMe } from '../collab'
import { devicePath, navigate, onLinkClick } from '../router'
import Shell from '../shell/Shell'
import { BadgeDot, Card, EmptyState, Segmented } from '../formwork/ui'
import { smallBtn, solidBtn, type Tone } from '../formwork/styles'
import { cx } from '../ui'
import { confirmDialog } from '../components/ui/ConfirmDialog'

const STATE: Record<AlarmState, { tone: Tone; label: string }> = { open: { tone: 'error', label: 'Terbuka' }, ack: { tone: 'warning', label: 'Ditangani' }, resolved: { tone: 'success', label: 'Selesai' } }
const FMT = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
const dur = (ms: number) => { const m = Math.max(0, Math.round(ms / 60_000)); return m < 60 ? `${m} mnt` : m < 1440 ? `${Math.floor(m / 60)} j ${m % 60} mnt` : `${Math.floor(m / 1440)} hari ${Math.floor((m % 1440) / 60)} j` }
const th = 'py-2 pr-3 text-left text-caption font-body text-(--color-muted)'

function Table({ rows, edit, now, onDone }: { rows: Alarm[]; edit: boolean; now: number; onDone: () => void }) {
  const [noting, setNoting] = useState<number | null>(null), [draft, setDraft] = useState(''), [err, setErr] = useState('')
  const [open, setOpen] = useState<Set<number>>(new Set())
  const data = useDataStore((s) => s.data)
  // Satu aksi per baris dalam proses: tombol nonaktif sampai server menjawab, supaya Ack/catatan tidak terkirim dua kali
  const [busy, setBusy] = useState<Set<number>>(() => new Set())
  const busyRef = useRef<Set<number>>(new Set())
  const run = async (id: number, p: () => Promise<string | null>, closeNote = false) => {
    if (busyRef.current.has(id)) return
    busyRef.current.add(id)
    setBusy(new Set(busyRef.current))
    try {
      const e = await p()
      setErr(e ?? '')
      if (!e) { if (closeNote) setNoting(null); onDone() }
    } catch {
      setErr('Gagal mengirim aksi alarm. Periksa koneksi lalu coba lagi.')
    } finally {
      busyRef.current.delete(id)
      setBusy(new Set(busyRef.current))
    }
  }
  // Root cause: alarm anak (parent ada di tabel ini) dilipat di bawah akarnya
  const ids = new Set(rows.map((a) => a.id))
  const kids = new Map<number, Alarm[]>()
  for (const a of rows) if (a.parent && ids.has(a.parent)) kids.set(a.parent, [...(kids.get(a.parent) ?? []), a])
  const top = rows.filter((a) => !a.parent || !ids.has(a.parent))
  const toggle = (id: number) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  // Sama dengan "Dampak" di detail perangkat: sorot di peta Digital Twin
  const highlight = (device: string) => {
    if (!data) return
    const imp = impactOf(buildGraph(data.devices, data.links), data.devices, [device])
    useAnalysis.getState().setImpactId(device)
    useAnalysis.getState().set({ kind: 'impact', devices: [device, ...imp.affected], links: imp.lostLinks, source: device })
    navigate('/digital-twin')
  }
  return (
    <div tabIndex={0} role="region" aria-label="Tabel alarm" className="overflow-x-auto">
      {err && <p role="alert" className="mb-2 text-caption text-(--color-error)">{err}</p>}
      <table className="w-full min-w-[760px] border-collapse text-body">
        <thead><tr className="border-b border-(--color-border)">
          <th scope="col" className={th}>Perangkat</th><th scope="col" className={th}>Mulai</th><th scope="col" className={th}>Durasi</th><th scope="col" className={th}>State</th><th scope="col" className={th}>Eskalasi</th><th scope="col" className={th}>Oleh</th><th scope="col" className={th}>Catatan</th>{edit && <th scope="col" className={th}><span className="sr-only">Aksi</span></th>}
        </tr></thead>
        <tbody>
          {top.flatMap((r) => [r, ...(open.has(r.id) ? kids.get(r.id) ?? [] : [])]).map((a) => (
            <tr key={a.id} className={cx('border-b border-(--color-border) align-top last:border-b-0', a.suppressed ? 'text-(--color-muted) opacity-70' : '', a.parent && ids.has(a.parent) ? 'bg-(--color-surface-2)' : '')}>
              <td className="py-2.5 pr-3">
                {a.parent && ids.has(a.parent) && <span aria-hidden className="mr-1.5 pl-3 text-(--color-muted)">└</span>}
                <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="text-(--color-fg) hover:underline">{a.name || a.device}</a>
                {kids.has(a.id) && (
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    <button type="button" aria-expanded={open.has(a.id)} className={smallBtn} onClick={() => toggle(a.id)}>{open.has(a.id) ? '▾' : '▸'} +{kids.get(a.id)!.length} terdampak</button>
                    {a.state !== 'resolved' && <button type="button" className={smallBtn} onClick={() => highlight(a.device)}>Sorot dampak</button>}
                  </span>
                )}
              </td>
              <td className="py-2.5 pr-3 text-caption tabular-nums text-(--color-muted)"><time dateTime={new Date(a.opened).toISOString()}>{FMT.format(a.opened)}</time></td>
              <td className="py-2.5 pr-3 tabular-nums">{dur((a.resolved_at ?? now) - a.opened)}</td>
              <td className="py-2.5 pr-3">{a.suppressed && a.state !== 'resolved' ? <BadgeDot tone="neutral">maintenance</BadgeDot> : <BadgeDot tone={STATE[a.state].tone}>{STATE[a.state].label}</BadgeDot>}</td>
              <td className="py-2.5 pr-3 tabular-nums">{a.escalations ? <span title="Dikirim ulang ke Telegram karena belum di-ack">{a.escalations}×</span> : <span className="text-(--color-muted)">–</span>}</td>
              <td className="py-2.5 pr-3 text-(--color-muted)">{a.ack_by ?? '–'}</td>
              <td className="max-w-72 py-2.5 pr-3">
                {noting === a.id
                  ? <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void run(a.id, () => alarmAction(a.id, 'note', { note: draft }), true) }}>
                      <input autoFocus aria-label={`Catatan alarm ${a.name}`} maxLength={500} value={draft} onChange={(e) => setDraft(e.target.value)} className="h-6 min-w-0 flex-1 rounded-ctl border border-(--color-border) bg-(--color-bg) px-2 text-caption" />
                      <button type="submit" disabled={busy.has(a.id)} aria-busy={busy.has(a.id)} className={smallBtn}>{busy.has(a.id) ? 'Menyimpan…' : 'Simpan'}</button>
                      <button type="button" disabled={busy.has(a.id)} className={smallBtn} onClick={() => setNoting(null)}>Batal</button>
                    </form>
                  : <span className="break-words text-(--color-muted)">{a.note ?? '–'}</span>}
              </td>
              {edit && (
                <td className="py-2.5 text-right whitespace-nowrap">
                  <span className="inline-flex gap-1.5">
                    {a.state === 'open' && <button type="button" disabled={busy.has(a.id)} aria-busy={busy.has(a.id)} className={smallBtn} onClick={() => void run(a.id, () => alarmAction(a.id, 'ack'))}>{busy.has(a.id) ? 'Mengirim…' : 'Ack'}</button>}
                    {noting !== a.id && <button type="button" disabled={busy.has(a.id)} className={smallBtn} onClick={() => { setNoting(a.id); setDraft(a.note ?? ''); setErr('') }}>Catatan</button>}
                  </span>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const SCOPE: Record<MaintWindow['scope'], string> = { device: 'Perangkat', building: 'Gedung', all: 'Semua' }
const field = 'h-8 rounded-ctl border border-(--color-border) bg-(--color-bg) px-2 text-body'
// datetime-local memakai waktu lokal tanpa zona: ubah ke/dari ms
const toLocal = (t: number) => { const d = new Date(t - new Date(t).getTimezoneOffset() * 60_000); return d.toISOString().slice(0, 16) }

function MaintForm() {
  const data = useDataStore((s) => s.data), buildings = data?.buildings ?? [], devices = data?.devices.features ?? []
  const [f, setF] = useState(() => { const t = Math.floor(Date.now() / 60_000) * 60_000; return { title: '', scope: 'building' as MaintWindow['scope'], target: '', start: toLocal(t), end: toLocal(t + 2 * 3_600_000) } })
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const opts = f.scope === 'building' ? buildings.map((b) => ({ id: b.id, name: b.name })) : f.scope === 'device' ? devices.map((d) => ({ id: d.properties.id, name: d.properties.name })) : []
  const submit = async () => {
    setBusy(true)
    try {
      const e = await maintAction({ create: { title: f.title, scope: f.scope, target: f.scope === 'all' ? null : f.target, start: new Date(f.start).getTime(), end: new Date(f.end).getTime() } })
      setErr(e ?? '')
      if (!e) setF({ ...f, title: '' })
    } catch {
      setErr('Gagal menyimpan jadwal maintenance.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <label className="flex min-w-56 flex-1 flex-col gap-1 text-caption text-(--color-muted)">Judul
        <input required maxLength={100} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="mis. Ganti UPS gedung A" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-caption text-(--color-muted)">Cakupan
        <select value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value as MaintWindow['scope'], target: '' })} className={field}>
          {Object.entries(SCOPE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      {f.scope !== 'all' && (
        <label className="flex min-w-48 flex-col gap-1 text-caption text-(--color-muted)">Target
          <select required value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} className={field}>
            <option value="">Pilih {f.scope === 'building' ? 'gedung' : 'perangkat'}</option>
            {opts.map((o) => <option key={o.id} value={o.id}>{o.name || o.id}</option>)}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1 text-caption text-(--color-muted)">Mulai
        <input required type="datetime-local" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-caption text-(--color-muted)">Selesai
        <input required type="datetime-local" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} className={field} />
      </label>
      <button type="submit" disabled={busy} className={solidBtn}>Jadwalkan</button>
      {err && <p role="alert" className="basis-full text-caption text-(--color-error)">{err}</p>}
    </form>
  )
}

function Maintenance({ edit, now }: { edit: boolean; now: number }) {
  const windows = useAlarms((s) => s.windows)
  const data = useDataStore((s) => s.data), buildings = data?.buildings ?? [], devices = data?.devices.features ?? []
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState<Set<number>>(() => new Set())
  const busyRef = useRef<Set<number>>(new Set())
  const remove = async (w: MaintWindow) => {
    if (busyRef.current.has(w.id)) return
    if (!(await confirmDialog({ title: `Hapus window "${w.title}"?`, body: 'Alarm perangkat yang tercakup tidak lagi diredam.', danger: true, confirmText: 'Hapus' }))) return
    if (busyRef.current.has(w.id)) return
    busyRef.current.add(w.id)
    setBusy(new Set(busyRef.current))
    try {
      setErr((await maintAction({ remove: w.id })) ?? '')
    } catch {
      setErr('Gagal menghapus jadwal maintenance.')
    } finally {
      busyRef.current.delete(w.id)
      setBusy(new Set(busyRef.current))
    }
  }
  const name = (w: MaintWindow) => w.scope === 'all' ? 'Semua perangkat' : w.scope === 'building' ? buildings.find((b) => b.id === w.target)?.name ?? w.target : devices.find((d) => d.properties.id === w.target)?.properties.name ?? w.target
  return (
    <>
      <Card title="Jadwal maintenance" subtitle="Selama window aktif, alarm perangkat yang tercakup diredam dan notifikasi Telegram tidak dikirim" meta={<span className="tabular-nums">{windows.filter((w) => w.start <= now).length} aktif, {windows.filter((w) => w.start > now).length} terjadwal</span>}>
        {err && <p role="alert" className="mb-2 text-caption text-(--color-error)">{err}</p>}
        {windows.length ? (
          <div tabIndex={0} role="region" aria-label="Tabel jadwal maintenance" className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-body">
              <thead><tr className="border-b border-(--color-border)">
                <th scope="col" className={th}>Judul</th><th scope="col" className={th}>Cakupan</th><th scope="col" className={th}>Mulai</th><th scope="col" className={th}>Selesai</th><th scope="col" className={th}>Status</th><th scope="col" className={th}>Oleh</th>{edit && <th scope="col" className={th}><span className="sr-only">Aksi</span></th>}
              </tr></thead>
              <tbody>
                {windows.map((w) => (
                  <tr key={w.id} className="border-b border-(--color-border) align-top last:border-b-0">
                    <td className="py-2.5 pr-3">{w.title}</td>
                    <td className="py-2.5 pr-3"><span className="text-(--color-muted)">{SCOPE[w.scope]}</span>{w.scope !== 'all' && <> · {name(w)}</>}</td>
                    <td className="py-2.5 pr-3 text-caption tabular-nums text-(--color-muted)"><time dateTime={new Date(w.start).toISOString()}>{FMT.format(w.start)}</time></td>
                    <td className="py-2.5 pr-3 text-caption tabular-nums text-(--color-muted)"><time dateTime={new Date(w.end).toISOString()}>{FMT.format(w.end)}</time></td>
                    <td className="py-2.5 pr-3">{w.start <= now ? <BadgeDot tone="warning">Aktif</BadgeDot> : <BadgeDot tone="neutral">Terjadwal</BadgeDot>}</td>
                    <td className="py-2.5 pr-3 text-(--color-muted)">{w.created_by ?? '–'}</td>
                    {edit && <td className="py-2.5 text-right"><button type="button" disabled={busy.has(w.id)} aria-busy={busy.has(w.id)} className={smallBtn} onClick={() => void remove(w)}>{busy.has(w.id) ? 'Menghapus…' : 'Hapus'}</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState title="Tidak ada maintenance" description="Window aktif dan terjadwal muncul di sini." />}
      </Card>
      {edit && <Card title="Buat window" subtitle="Durasi maksimal 7 hari"><MaintForm /></Card>}
    </>
  )
}

export default function Alarms() {
  const active = useAlarms((s) => s.active), ok = useAlarms((s) => s.ok), now = useAlarms((s) => s.at)
  const edit = canEdit(useMe((s) => s.role))
  const [done, setDone] = useState<Alarm[]>([])
  const loadDone = () => fetchAlarms('state=resolved&limit=100').then(setDone, () => undefined)
  useEffect(() => { void refreshAlarms(); void loadDone() }, [])
  const [tab, setTab] = useState<'alarm' | 'maintenance'>('alarm')
  const open = active.filter(isOpen).length, muted = active.filter((a) => a.suppressed).length, child = active.filter((a) => a.parent && !a.suppressed).length
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm' }]}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <div><Segmented label="Tampilan" value={tab} onChange={setTab} options={[{ value: 'alarm', label: 'Alarm' }, { value: 'maintenance', label: 'Maintenance' }]} /></div>
        {tab === 'maintenance' ? <Maintenance edit={edit} now={now} /> : <>
        <Card title="Alarm aktif" subtitle="Dibuka otomatis saat perangkat DOWN, ditutup otomatis saat UP lagi" meta={<span className="tabular-nums">{open} terbuka, {active.length - open - muted - child} ditangani{child ? `, ${child} terdampak` : ''}{muted ? `, ${muted} maintenance` : ''}</span>}>
          {active.length ? <Table rows={active} edit={edit} now={now} onDone={() => void loadDone()} />
            : <EmptyState title={ok ? 'Tidak ada alarm aktif' : 'Memuat alarm'} description={ok ? 'Semua perangkat yang dipantau sedang UP.' : 'Mengambil data dari server.'} />}
        </Card>
        <Card title="Riwayat" subtitle="100 alarm terakhir yang sudah selesai" meta={<span className="tabular-nums">{done.length} alarm</span>}>
          {done.length ? <Table rows={done} edit={edit} now={now} onDone={() => void loadDone()} />
            : <EmptyState title="Belum ada riwayat" description="Alarm yang sudah selesai muncul di sini." />}
        </Card>
        </>}
      </div>
    </Shell>
  )
}
