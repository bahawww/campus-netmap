// Kirim terjadwal (Laporan E): ringkasan SLA ke Telegram, mingguan atau bulanan.
import { useEffect, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Dialog } from '@astryxdesign/core/Dialog'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { colorVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useMe } from '../collab'
import { authed } from '../live'
import { toast } from '../toast'
import { dateTime } from '../format'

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

  return (
    <>
      {plan && (
        <p {...stylex.props(s.line)}>
          <span><strong {...stylex.props(s.strong)}>Laporan terjadwal:</strong> {WHEN[plan.freq]}{plan.freq !== 'off' && ' ke Telegram'}{plan.lastSent ? ` · terakhir terkirim ${dateTime(plan.lastSent, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}{plan.freq !== 'off' && !plan.telegram ? ' · belum akan terkirim: Telegram belum diatur' : ''}</span>
          <Button size="sm" variant="ghost" label="Atur" onClick={() => onOpenChange(true)} />
        </p>
      )}
      <Dialog isOpen={isOpen} onOpenChange={onOpenChange} width={420} purpose="form" aria-label="Kirim terjadwal">
        {isOpen && (
          <div {...stylex.props(s.dialog)}>
            <h2 {...stylex.props(s.h)}>Kirim terjadwal</h2>
            <p {...stylex.props(s.text)}>Ringkasan SLA kampus (uptime, gedung di bawah target, insiden) dikirim ke chat Telegram notifikasi.</p>
            <SegmentedControl label="Jadwal kirim" value={freq} onChange={(v) => setFreq(v as Freq)} isDisabled={!canEdit}>
              <SegmentedControlItem value="off" label="Mati" />
              <SegmentedControlItem value="weekly" label="Mingguan" />
              <SegmentedControlItem value="monthly" label="Bulanan" />
            </SegmentedControl>
            <p {...stylex.props(s.text)}>{freq === 'off' ? 'Tidak ada kiriman.' : `${WHEN[freq]} WIB.`} {plan && !plan.telegram && 'Telegram belum diatur di server, jadi jadwal tersimpan tetapi belum terkirim.'} {!canEdit && 'Hanya editor yang bisa mengubah jadwal.'}</p>
            <div {...stylex.props(s.actions)}>
              <Button variant="ghost" label="Batal" onClick={() => onOpenChange(false)} />
              <Button variant="primary" label="Simpan" isLoading={busy} isDisabled={!canEdit} onClick={() => void save()} />
            </div>
          </div>
        )}
      </Dialog>
    </>
  )
}

const s = stylex.create({
  line: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacingVars['--spacing-2'], margin: 0, fontSize: 13, color: colorVars['--color-text-secondary'] },
  strong: { color: colorVars['--color-text-primary'] },
  dialog: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-3'], padding: spacingVars['--spacing-4'] },
  h: { margin: 0, fontSize: 17, fontWeight: 600, color: colorVars['--color-text-primary'] },
  text: { margin: 0, fontSize: 13, color: colorVars['--color-text-secondary'] },
  actions: { display: 'flex', justifyContent: 'flex-end', gap: spacingVars['--spacing-2'] },
})
