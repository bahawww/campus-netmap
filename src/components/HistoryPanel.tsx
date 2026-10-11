import { useCallback, useEffect, useState } from 'react'
import { useLog } from '../collab'
import { api, type VersionInfo } from '../live'

// Riwayat perubahan (siapa mengubah apa) + versi data (snapshot di server, bisa dikembalikan)
const time = (t: number) => new Date(t).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

export default function HistoryPanel() {
  const log = useLog((s) => s.log)
  const [vers, setVers] = useState<VersionInfo[]>([])
  const [label, setLabel] = useState('')
  const [msg, setMsg] = useState('')
  const [open, setOpen] = useState(false)
  const reload = useCallback(() => { api.versions().then(setVers).catch(() => setMsg('Gagal memuat versi')) }, [])
  useEffect(() => { if (open) reload() }, [open, reload])

  return (
    <details className="data" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>Riwayat & versi</summary>
      <h3>Versi data</h3>
      <div className="row">
        <input value={label} placeholder="Nama versi (mis. sebelum bimbingan)" onChange={(e) => setLabel(e.target.value)} />
        <button onClick={async () => { await api.save(label.trim() || 'Manual'); setLabel(''); setMsg('Versi disimpan'); reload() }}>Simpan versi</button>
      </div>
      {msg && <p className="hint">{msg}</p>}
      <ul className="vers">
        {vers.length === 0 && <li><small>Belum ada versi. Versi otomatis dibuat tiap ±5 menit ada perubahan.</small></li>}
        {vers.slice(0, 30).map((v) => (
          <li key={v.id}>
            <div><b>{v.label}</b>{v.auto ? ' ' : ' ★'} <small>{time(v.t)}</small></div>
            <small>{v.counts.buildings} gedung · {v.counts.rooms} ruangan · {v.counts.devices} perangkat · {v.counts.links} kabel</small>
            <button onClick={async () => {
              if (!confirm(`Kembalikan seluruh data ke versi "${v.label}" (${time(v.t)})?\nKondisi sekarang disimpan dulu sebagai versi baru, dan semua editor yang online ikut berubah.`)) return
              const r = await api.restore(v.id)
              setMsg(r.ok ? 'Data dikembalikan' : 'Gagal mengembalikan'); reload()
            }}>Kembalikan</button>
          </li>
        ))}
      </ul>
      <h3>Log perubahan</h3>
      <ul className="vers log">
        {log.length === 0 && <li><small>Belum ada perubahan sejak log dinyalakan.</small></li>}
        {log.slice(0, 60).map((l, i) => <li key={i}><small>{time(l.t)}</small> <b>{l.u}</b> {l.x}</li>)}
      </ul>
    </details>
  )
}
