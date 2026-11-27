import { useCallback, useEffect, useState } from 'react'
import { useLog, useMe } from '../collab'
import { api, type VersionInfo } from '../live'
import { confirmDialog } from './ui/ConfirmDialog'
import { toast } from './ui/Toast'
import { Skeleton } from './ui/Skeleton'
import { btn, h3, hint, input, row, section, summary } from '../ui'

const versList = 'my-1 mb-2 max-h-60 list-none divide-y divide-slate-100 overflow-auto p-0 text-xs'

// Riwayat perubahan (siapa mengubah apa) + versi data (snapshot di server, bisa dikembalikan)
const FMT = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) // dibuat sekali (Intl mahal)
const time = (t: number) => FMT.format(t)

export default function HistoryPanel() {
  const log = useLog((s) => s.log)
  const isAdmin = useMe((s) => s.role === 'admin')
  const [vers, setVers] = useState<VersionInfo[] | null>(null) // null = masih memuat
  const [label, setLabel] = useState('')
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState(false)
  const reload = useCallback(() => { api.versions().then(setVers).catch(() => { setVers((v) => v ?? []); setMsg('Gagal memuat versi') }) }, [])
  useEffect(() => { if (open) reload() }, [open, reload])

  return (
    <details className={section} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className={summary}>Riwayat & versi</summary>
      {open && <>{/* isi hanya dirender saat dibuka */}
      <h3 className={h3}>Versi data</h3>
      <div className={row}>
        <input className={input} value={label} placeholder="Nama versi (mis. sebelum bimbingan)" onChange={(e) => setLabel(e.target.value)} />
        <button className={btn('primary')} onClick={async () => {
          try {
            const r = await api.save(label.trim() || 'Manual')
            if (!r.ok) throw new Error(String(r.status))
            setLabel(''); setMsg('Versi disimpan'); reload()
          } catch { toast.error('Gagal menyimpan versi') }
        }}>Simpan versi</button>
      </div>
      {msg && <p className={hint}>{msg}</p>}
      <ul className={versList}>
        {vers === null && <li role="status" aria-label="Memuat versi…" className="space-y-2 py-2"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></li>}
        {vers?.length === 0 && <li className="py-1.5 text-slate-500">Belum ada versi. Versi otomatis dibuat tiap ±5 menit ada perubahan.</li>}
        {vers?.slice(0, 30).map((v) => (
          <li key={v.id} className="flex flex-col items-start gap-1 py-2">
            <div><b className="font-semibold text-slate-800">{v.label}</b>{v.auto ? ' ' : ' ★'} <small className="text-slate-400">{time(v.t)}</small></div>
            <small className="text-slate-500">{v.counts.buildings} gedung · {v.counts.rooms} ruangan · {v.counts.devices} perangkat · {v.counts.links} kabel</small>
            {isAdmin && <button className={btn('default', 'sm')} onClick={async () => {
              if (!(await confirmDialog({ title: `Kembalikan data ke versi "${v.label}"?`, body: `Versi ${time(v.t)}.\nKondisi sekarang disimpan dulu sebagai versi baru, dan semua editor yang online ikut berubah.`, danger: true, confirmText: 'Kembalikan' }))) return
              try {
                const r = await api.restore(v.id)
                setMsg(r.ok ? 'Data dikembalikan' : 'Gagal mengembalikan'); reload()
              } catch { toast.error('Gagal mengembalikan versi') }
            }}>Kembalikan</button>}
          </li>
        ))}
      </ul>
      <h3 className={h3}>Log perubahan</h3>
      <ul className={versList}>
        {log.length === 0 && <li className="py-1.5 text-slate-500">Belum ada perubahan sejak log dinyalakan.</li>}
        {log.slice(0, 60).map((l, i) => <li key={i} className="py-1.5"><small className="text-slate-400">{time(l.t)}</small> <b className="font-semibold">{l.u}</b> {l.x}</li>)}
      </ul>
      </>}
    </details>
  )
}
