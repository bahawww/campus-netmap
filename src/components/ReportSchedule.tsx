// Kirim terjadwal (Laporan, hi-fi 18 Des): kartu jadwal + dialog (lembar bawah di ponsel).
// Server (server/reports.ts) menyimpan satu jadwal: ringkasan SLA kampus ke chat Telegram notifikasi, mingguan (Senin 07.00, 7 hari)
// atau bulanan (tanggal 1 07.00, 30 hari). GET semua peran, POST {freq} editor ke atas. Tidak ada email, penerima, atau isi pilihan.
import { useEffect, useState } from 'react'
import { BottomSheet, Button, Card, Dialog, IconButton, Notice, SegmentedControl, SegmentedControlItem, Switch } from '../ui'
import { useMe } from '../collab'
import { authed } from '../live'
import { toast } from '../toast'
import { dateTime } from '../format'
import { Check, CheckCircle2, Send, X } from '../icons'
import { useMedia } from '../shell/phone'
import { cn } from '../ui/cn'
import { CAMPUS_TZ, SPAN, WHEN, nextSend, type ScheduleFreq } from './reportSchedule'

type Freq = 'off' | ScheduleFreq
interface Schedule { freq: Freq; lastSent: number | null; telegram: boolean }

const CONTENT = ['Uptime rata-rata kampus', 'Gedung di bawah target', 'Jumlah insiden']
const fmtNext = (t: number) => dateTime(t, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: CAMPUS_TZ })
const fmtSent = (t: number) => dateTime(t, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: CAMPUS_TZ })

export function ReportSchedule({ isOpen, onOpenChange }: { isOpen: boolean; onOpenChange: (v: boolean) => void }) {
  const [plan, setPlan] = useState<Schedule | null>(null)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState<ScheduleFreq | null>(null) // null = ikut jadwal tersimpan
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)
  const role = useMe((st) => st.role)
  const canEdit = role === 'editor' || role === 'admin'
  const phone = useMedia('(max-width: 699.98px)')

  const read = async (init?: RequestInit) => {
    const r = authed(await fetch('/api/report-schedule', init))
    if (!r.ok) throw new Error(String(r.status))
    const v = (await r.json()) as Schedule
    if (v?.freq) { setPlan(v); setFailed(false); setNow(Date.now()) }
  }
  useEffect(() => { void read().catch(() => setFailed(true)) }, [])

  const active = plan && plan.freq !== 'off' ? plan.freq : null
  const draft = picked ?? active ?? 'weekly'
  const setOpen = (v: boolean) => {
    if (!v) setPicked(null) // dibuka lagi: mulai dari jadwal tersimpan
    onOpenChange(v)
  }

  const save = async (freq: Freq) => {
    setBusy(true)
    try {
      await read({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ freq }) })
      toast.success(freq === 'off' ? 'Kirim terjadwal dijeda' : 'Jadwal laporan disimpan')
      setOpen(false)
    } catch { toast.error('Gagal menyimpan jadwal laporan') }
    setBusy(false)
  }
  // Sakelar: mati = jeda langsung; nyala = pilih jadwal dulu di dialog
  const toggle = (on: boolean) => (on ? setOpen(true) : void save('off'))

  const form = <ScheduleForm draft={draft} setDraft={setPicked} canEdit={canEdit} telegram={plan?.telegram ?? true} />
  const next = <span className="text-caption text-muted tabular-nums">Berikutnya <span className="text-fg">{fmtNext(nextSend(draft, now))}</span></span>
  const saveBtn = <Button variant="primary" size="md" label="Simpan jadwal" isLoading={busy} isDisabled={!canEdit} width={phone ? '100%' : undefined} onClick={() => void save(draft)} />
  const row = 'border-t border-hairline py-4 sm:px-6'

  return (
    <section id="kirim-terjadwal" aria-labelledby="kirim-terjadwal-judul" className="flex min-w-0 flex-col print:hidden">
      <Card padding={0} className="flex flex-col max-sm:rounded-none max-sm:bg-transparent max-sm:inset-ring-0">
        <header className="flex items-start justify-between gap-3 pt-5 pb-4 sm:px-6">
          <div className="flex min-w-0 flex-col">
            <h2 id="kirim-terjadwal-judul" className="text-title font-title text-fg">Kirim terjadwal</h2>
            <p className="m-0 text-caption text-muted">Dikirim ke chat Telegram notifikasi, jam WIB.</p>
          </div>
          <Button variant="secondary" size="sm" label="Ubah jadwal" aria-haspopup="dialog" onClick={() => setOpen(true)} />
        </header>

        <div className={cn('flex items-center gap-3', row)}>
          <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-tile bg-background-muted text-muted"><Send size={16} /></span>
          <div className="flex min-w-0 grow flex-col">
            <span className={cn('text-body font-title', active ? 'text-fg' : 'text-muted')}>Ringkasan SLA kampus</span>
            <span className="text-caption text-muted tabular-nums">{active ? `${WHEN[active]} · ${SPAN[active]} · Telegram` : failed ? 'Jadwal belum termuat' : 'Belum dijadwalkan'}</span>
          </div>
          <div className="flex shrink-0 flex-col items-end text-end max-sm:hidden">
            <span className="text-caption text-muted">{active ? 'Berikutnya' : 'Status'}</span>
            <span className="text-caption text-fg tabular-nums">{active ? fmtNext(nextSend(active, now)) : 'Dijeda'}</span>
          </div>
          <Switch size="sm" label="Kirim ringkasan SLA terjadwal" isLabelHidden value={!!active} isDisabled={!canEdit || !plan || busy} onChange={toggle} />
        </div>

        {active && plan && !plan.telegram && (
          <div className={row}>
            <Notice status="warning" title="Telegram belum diatur di server" description="Jadwal tersimpan, tetapi belum terkirim sampai token dan chat Telegram diisi." />
          </div>
        )}

        <p className={cn('m-0 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-muted tabular-nums', row)}>
          {plan?.lastSent
            ? <><CheckCircle2 aria-hidden="true" size={16} className="shrink-0 text-status-normal" />Terakhir terkirim {fmtSent(plan.lastSent)}</>
            : 'Belum pernah terkirim.'}
          {!canEdit && <span className="ms-auto">Hanya editor yang bisa mengubah jadwal.</span>}
        </p>
      </Card>

      {phone ? (
        <BottomSheet label="Kirim laporan terjadwal" isOpen={isOpen} onOpenChange={setOpen} height="auto">
          <div className="flex flex-col gap-6">
            <DialogHead onClose={() => setOpen(false)} />
            {form}
            <div className="-mx-4 flex flex-col items-center gap-3 border-t border-hairline px-4 pt-4">
              {next}
              {saveBtn}
            </div>
          </div>
        </BottomSheet>
      ) : (
        <Dialog label="Kirim laporan terjadwal" isOpen={isOpen} onOpenChange={setOpen} width={480}>
          <div className="flex flex-col gap-6 p-6">
            <DialogHead onClose={() => setOpen(false)} />
            {form}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline px-6 py-4">
            {next}
            <div className="flex gap-2">
              <Button variant="secondary" size="md" label="Batal" onClick={() => setOpen(false)} />
              {saveBtn}
            </div>
          </div>
        </Dialog>
      )}
    </section>
  )
}

function DialogHead({ onClose }: { onClose: () => void }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col">
        <p className="m-0 text-title font-title text-fg">Kirim laporan terjadwal</p>
        <p className="m-0 text-caption text-muted">Ringkasan SLA kampus dikirim sebagai pesan ke chat Telegram notifikasi.</p>
      </div>
      <IconButton variant="ghost" size="sm" label="Tutup" icon={<X size={16} />} onClick={onClose} />
    </div>
  )
}

function ScheduleForm({ draft, setDraft, canEdit, telegram }: { draft: ScheduleFreq; setDraft: (v: ScheduleFreq) => void; canEdit: boolean; telegram: boolean }) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <p className="m-0 text-caption font-title text-fg">Isi laporan</p>
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
          {CONTENT.map((c) => (
            <li key={c} className="flex items-center gap-2 text-body text-fg"><Check aria-hidden="true" size={16} className="shrink-0 text-muted" />{c}</li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-2">
        <p className="m-0 text-caption font-title text-fg">Jadwal</p>
        <SegmentedControl size="md" label="Jadwal kirim" layout="fill" className="sm:w-64" value={draft} onChange={(v) => setDraft(v as ScheduleFreq)} isDisabled={!canEdit}>
          <SegmentedControlItem value="weekly" label="Mingguan" />
          <SegmentedControlItem value="monthly" label="Bulanan" />
        </SegmentedControl>
        <p className="m-0 text-caption text-muted">{WHEN[draft]} WIB, {SPAN[draft]}.</p>
      </div>
      <div className="flex flex-col gap-2">
        <p className="m-0 text-caption font-title text-fg">Penerima</p>
        <p className="m-0 flex items-center gap-2 text-body text-fg"><Send aria-hidden="true" size={16} className="shrink-0 text-muted" />Chat Telegram notifikasi</p>
        <p className="m-0 text-caption text-muted">{telegram ? 'Chat diatur di server oleh admin.' : 'Telegram belum diatur di server: jadwal tersimpan, tetapi belum terkirim.'}</p>
      </div>
      {!canEdit && <Notice status="info" title="Hanya editor yang bisa mengubah jadwal" />}
    </>
  )
}
