// Kirim terjadwal (Laporan E): ringkasan SLA ke Telegram, mingguan atau bulanan.
// Baris pertama Pusat ekspor; pengaturannya terbuka di tempat (bukan dialog), sesuai aturan tanpa overlay.
import { useEffect, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import * as stylex from '@stylexjs/stylex'
import { useMe } from '../collab'
import { authed } from '../live'
import { toast } from '../toast'
import { dateTime } from '../format'
import { Send } from '../icons'
import { c, r } from '../styles/app.stylex'
import { fw, t } from '../styles/ui'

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
    <div id="kirim-terjadwal" {...stylex.props(s.root)}>
      <div {...stylex.props(s.row)}>
        <div {...stylex.props(s.main)}>
          <Send aria-hidden="true" size={16} {...stylex.props(s.icon)} />
          <div {...stylex.props(s.text)}>
            <span {...stylex.props(t.body, fw.title, s.fg)}>Kirim terjadwal</span>
            <span {...stylex.props(t.caption, s.muted)}>{status}</span>
          </div>
        </div>
        <span {...stylex.props(s.btn)}>
          <Button xstyle={s.full} variant="secondary" label={isOpen ? 'Tutup' : 'Atur jadwal'} aria-expanded={isOpen} aria-controls="jadwal-laporan" onClick={() => onOpenChange(!isOpen)} />
        </span>
      </div>
      {isOpen && (
        <div id="jadwal-laporan" role="group" aria-label="Kirim terjadwal" {...stylex.props(s.editor)}>
          <p {...stylex.props(t.caption, s.muted)}>Ringkasan SLA kampus (uptime, gedung di bawah target, insiden) dikirim ke chat Telegram notifikasi.</p>
          <SegmentedControl label="Jadwal kirim" className="nm-coarse-kids" value={freq} onChange={(v) => setFreq(v as Freq)} isDisabled={!canEdit}>
            <SegmentedControlItem value="off" label="Mati" />
            <SegmentedControlItem value="weekly" label="Mingguan" />
            <SegmentedControlItem value="monthly" label="Bulanan" />
          </SegmentedControl>
          <p {...stylex.props(t.caption, s.muted)}>{freq === 'off' ? 'Tidak ada kiriman.' : `${WHEN[freq]} WIB.`} {plan && !plan.telegram && 'Telegram belum diatur di server, jadi jadwal tersimpan tetapi belum terkirim.'} {!canEdit && 'Hanya editor yang bisa mengubah jadwal.'}</p>
          <div {...stylex.props(s.actions)}>
            <Button variant="primary" label="Simpan jadwal" xstyle={s.pill} isLoading={busy} isDisabled={!canEdit} onClick={() => void save()} />
            <Button variant="ghost" label="Batal" onClick={() => onOpenChange(false)} />
          </div>
        </div>
      )}
    </div>
  )
}

const s = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingBottom: '0.75rem', borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: c.hairline },
  row: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', paddingTop: '0.25rem' },
  main: { display: 'flex', minWidth: 0, flex: '1 1 14rem', alignItems: 'flex-start', gap: '0.75rem' },
  icon: { marginTop: '0.125rem', flexShrink: 0, color: c.muted },
  text: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '0.125rem' },
  fg: { color: c.fg },
  muted: { color: c.muted, margin: 0 },
  btn: { minWidth: '9rem', flexShrink: 0 },
  full: { width: '100%' },
  pill: { borderRadius: r.pill },
  editor: { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.75rem', paddingInlineStart: '1.75rem' },
  actions: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
})
