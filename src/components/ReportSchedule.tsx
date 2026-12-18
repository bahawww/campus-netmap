// Kirim terjadwal (Laporan E): ringkasan SLA ke Telegram, mingguan atau bulanan.
// Baris pertama Pusat ekspor; pengaturannya terbuka di tempat (bukan dialog), sesuai aturan tanpa overlay.
import { useEffect, useState } from 'react'
import { Button, SegmentedControl, SegmentedControlItem } from '../ui'
import { useMe } from '../collab'
import { authed } from '../live'
import { toast } from '../toast'
import { dateTime } from '../format'
import { Send } from '../icons'

type Freq = 'off' | 'weekly' | 'monthly'
interface Schedule { freq: Freq; lastSent: number | null; telegram: boolean }
const WHEN: Record<Freq, string> = { off: 'Belum dijadwalkan', weekly: 'Mingguan, Senin 07.00', monthly: 'Bulanan, tanggal 1 pukul 07.00' }

export function ReportSchedule({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (v: boolean) => void }) {
  const [plan, setPlan] = useState<Schedule | null>(null)
  const [freq, setFreq] = useState<Freq>('off')
  const [busy, setBusy] = useState(false)
  const role = useMe((st) => st.role)
  const canEdit = role === 'editor' || role === 'admin'
  const read = async (init?: RequestInit) => {
    const r = authed(await fetch('/api/report-schedule', init))
    if (!r.ok) throw new Error(String(r.status))
    const v = (await r.json()) as Schedule
    if (v?.freq) { setPlan(v); setFreq(v.freq) }
  }
  useEffect(() => { void read().catch(() => undefined) }, [])

  const save = async () => {
    setBusy(true)
    try {
      await read({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ freq }) })
      toast.success('Jadwal laporan disimpan')
      onOpenChange(false)
    } catch { toast.error('Gagal menyimpan jadwal laporan') }
    setBusy(false)
  }

  const status = plan
    ? `${WHEN[plan.freq]}${plan.freq !== 'off' ? ' ke Telegram' : ''}.${plan.lastSent ? ` Terakhir terkirim ${dateTime(plan.lastSent, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}.` : ''}${plan.freq !== 'off' && !plan.telegram ? ' Belum akan terkirim: Telegram belum diatur.' : ''}`
    : 'Ringkasan SLA kampus dikirim ke chat Telegram notifikasi.'

  return (
    <div id="kirim-terjadwal" className="flex flex-col gap-3 border-b border-hairline pb-3">
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex min-w-0 grow shrink basis-56 items-start gap-3">
          <Send aria-hidden="true" size={16} className="shrink-0 text-muted" style={{ marginTop: 2 }} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-body font-title text-fg">Kirim terjadwal</span>
            <span className="text-caption text-muted m-0">{status}</span>
          </div>
        </div>
        <span className="min-w-36 shrink-0">
          <Button width="100%" variant="secondary" size="sm" label={isOpen ? 'Tutup' : 'Atur jadwal'} aria-expanded={isOpen} aria-controls="jadwal-laporan" onClick={() => onOpenChange(!isOpen)} />
        </span>
      </div>
      {isOpen && (
        <div id="jadwal-laporan" role="group" aria-label="Kirim terjadwal" className="flex flex-col items-start gap-3 ps-7">
          <p className="text-caption text-muted m-0">Ringkasan SLA kampus (uptime, gedung di bawah target, insiden) dikirim ke chat Telegram notifikasi.</p>
          <SegmentedControl size="sm" label="Jadwal kirim" value={freq} onChange={(v) => setFreq(v as Freq)} isDisabled={!canEdit}>
            <SegmentedControlItem value="off" label="Nonaktif" />
            <SegmentedControlItem value="weekly" label="Mingguan" />
            <SegmentedControlItem value="monthly" label="Bulanan" />
          </SegmentedControl>
          <p className="text-caption text-muted m-0">{freq === 'off' ? 'Tidak ada kiriman.' : `${WHEN[freq]} WIB.`} {plan && !plan.telegram && 'Telegram belum diatur di server, jadi jadwal tersimpan tetapi belum terkirim.'} {!canEdit && 'Hanya editor yang bisa mengubah jadwal.'}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" label="Simpan jadwal" isLoading={busy} isDisabled={!canEdit} onClick={() => void save()} />
            <Button variant="ghost" size="sm" label="Batal" onClick={() => onOpenChange(false)} />
          </div>
        </div>
      )}
    </div>
  )
}
