// Alarm: perangkat DOWN membuka alarm, UP menutupnya otomatis (server/alarms.ts). Editor bisa acknowledge dan menambah catatan.
import { useEffect, useState } from 'react'
import { alarmAction, fetchAlarms, refreshAlarms, useAlarms, type Alarm, type AlarmState } from '../alarms'
import { canEdit, useMe } from '../collab'
import { devicePath, onLinkClick } from '../router'
import Shell from '../shell/Shell'
import { BadgeDot, Card, EmptyState } from '../formwork/ui'
import { smallBtn, type Tone } from '../formwork/styles'

const STATE: Record<AlarmState, { tone: Tone; label: string }> = { open: { tone: 'error', label: 'Terbuka' }, ack: { tone: 'warning', label: 'Ditangani' }, resolved: { tone: 'success', label: 'Selesai' } }
const FMT = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
const dur = (ms: number) => { const m = Math.max(0, Math.round(ms / 60_000)); return m < 60 ? `${m} mnt` : m < 1440 ? `${Math.floor(m / 60)} j ${m % 60} mnt` : `${Math.floor(m / 1440)} hari ${Math.floor((m % 1440) / 60)} j` }
const th = 'py-2 pr-3 text-left text-caption font-body text-(--color-muted)'

function Table({ rows, edit, now, onDone }: { rows: Alarm[]; edit: boolean; now: number; onDone: () => void }) {
  const [noting, setNoting] = useState<number | null>(null), [draft, setDraft] = useState(''), [err, setErr] = useState('')
  const run = async (p: Promise<string | null>) => { const e = await p; setErr(e ?? ''); if (!e) { setNoting(null); onDone() } }
  return (
    <div className="overflow-x-auto">
      {err && <p role="alert" className="mb-2 text-caption text-(--color-error)">{err}</p>}
      <table className="w-full min-w-[760px] border-collapse text-body">
        <thead><tr className="border-b border-(--color-border)">
          <th scope="col" className={th}>Perangkat</th><th scope="col" className={th}>Mulai</th><th scope="col" className={th}>Durasi</th><th scope="col" className={th}>State</th><th scope="col" className={th}>Oleh</th><th scope="col" className={th}>Catatan</th>{edit && <th scope="col" className={th}><span className="sr-only">Aksi</span></th>}
        </tr></thead>
        <tbody>
          {rows.map((a) => (
            <tr key={a.id} className="border-b border-(--color-border) align-top last:border-b-0">
              <td className="py-2.5 pr-3"><a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="text-(--color-fg) hover:underline">{a.name || a.device}</a></td>
              <td className="py-2.5 pr-3 text-caption tabular-nums text-(--color-muted)"><time dateTime={new Date(a.opened).toISOString()}>{FMT.format(a.opened)}</time></td>
              <td className="py-2.5 pr-3 tabular-nums">{dur((a.resolved_at ?? now) - a.opened)}</td>
              <td className="py-2.5 pr-3"><BadgeDot tone={STATE[a.state].tone}>{STATE[a.state].label}</BadgeDot></td>
              <td className="py-2.5 pr-3 text-(--color-muted)">{a.ack_by ?? '–'}</td>
              <td className="max-w-72 py-2.5 pr-3">
                {noting === a.id
                  ? <form className="flex items-center gap-1.5" onSubmit={(e) => { e.preventDefault(); void run(alarmAction(a.id, 'note', { note: draft })) }}>
                      <input autoFocus aria-label={`Catatan alarm ${a.name}`} maxLength={500} value={draft} onChange={(e) => setDraft(e.target.value)} className="h-6 min-w-0 flex-1 rounded-ctl border border-(--color-border) bg-(--color-bg) px-2 text-caption" />
                      <button type="submit" className={smallBtn}>Simpan</button>
                      <button type="button" className={smallBtn} onClick={() => setNoting(null)}>Batal</button>
                    </form>
                  : <span className="break-words text-(--color-muted)">{a.note ?? '–'}</span>}
              </td>
              {edit && (
                <td className="py-2.5 text-right whitespace-nowrap">
                  <span className="inline-flex gap-1.5">
                    {a.state === 'open' && <button type="button" className={smallBtn} onClick={() => void run(alarmAction(a.id, 'ack'))}>Ack</button>}
                    {noting !== a.id && <button type="button" className={smallBtn} onClick={() => { setNoting(a.id); setDraft(a.note ?? ''); setErr('') }}>Catatan</button>}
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

export default function Alarms() {
  const active = useAlarms((s) => s.active), ok = useAlarms((s) => s.ok), now = useAlarms((s) => s.at)
  const edit = canEdit(useMe((s) => s.role))
  const [done, setDone] = useState<Alarm[]>([])
  const loadDone = () => fetchAlarms('state=resolved&limit=100').then(setDone, () => undefined)
  useEffect(() => { void refreshAlarms(); void loadDone() }, [])
  const open = active.filter((a) => a.state === 'open').length
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Alarm' }]}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <Card title="Alarm aktif" subtitle="Dibuka otomatis saat perangkat DOWN, ditutup otomatis saat UP lagi" meta={<span className="tabular-nums">{open} terbuka, {active.length - open} ditangani</span>}>
          {active.length ? <Table rows={active} edit={edit} now={now} onDone={() => void loadDone()} />
            : <EmptyState title={ok ? 'Tidak ada alarm aktif' : 'Memuat alarm'} description={ok ? 'Semua perangkat yang dipantau sedang UP.' : 'Mengambil data dari server.'} />}
        </Card>
        <Card title="Riwayat" subtitle="100 alarm terakhir yang sudah selesai" meta={<span className="tabular-nums">{done.length} alarm</span>}>
          {done.length ? <Table rows={done} edit={edit} now={now} onDone={() => void loadDone()} />
            : <EmptyState title="Belum ada riwayat" description="Alarm yang sudah selesai muncul di sini." />}
        </Card>
      </div>
    </Shell>
  )
}
