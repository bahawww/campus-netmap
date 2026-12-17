import { useEffect, useId, useRef, useState } from 'react'
import { Calendar, CircleX, Clock } from 'lucide-react' // belum ada di src/icons.ts (bukan milik W3)
import { cn } from './cn'
import { FIELD_SKIN, Field, fieldBorder, type FieldStatus } from './formField'
import { FOCUS, HEIGHT, type ControlSize } from './control'

/** "YYYY-MM-DDTHH:mm" waktu lokal (sama dengan nilai input datetime-local). */
export type ISODateTimeString = string & { readonly __brand: 'ISODateTimeString' }

export type DateTimeInputProps = {
  label: string
  size?: ControlSize
  value: ISODateTimeString | undefined
  onChange: (value: ISODateTimeString | undefined) => void
  isLabelHidden?: boolean
  isRequired?: boolean
  isDisabled?: boolean
  description?: string
  status?: FieldStatus
  width?: string | number
  className?: string
}

const MONTHS = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember']
const p2 = (n: number) => String(n).padStart(2, '0')
const split = (v: string | undefined) => { const [d = '', t = ''] = (v ?? '').split('T'); return { d, t: t.slice(0, 5) } }
const fmtDate = (d: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1][0].toUpperCase()}${MONTHS[Number(m[2]) - 1].slice(1)} ${m[1]}` : '' }
const fmtTime = (t: string) => t.replace(':', '.')

/** Tanggal ketikan -> "YYYY-MM-DD" ("" bila bukan tanggal yang ada). Menerima 2026-12-17, 17/12/2026, 17-12-2026, 17 Desember 2026. */
export function parseDate(s: string): string {
  const t = s.trim().toLowerCase()
  let y: number, mo: number, d: number
  let m: RegExpExecArray | null
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t))) { y = +m[1]; mo = +m[2]; d = +m[3] }
  else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t))) { d = +m[1]; mo = +m[2]; y = +m[3] }
  else if ((m = /^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/.exec(t))) { d = +m[1]; mo = MONTHS.findIndex((x) => x === m![2] || x.slice(0, 3) === m![2]) + 1; y = +m[3] }
  else return ''
  const dt = new Date(y, mo - 1, d)
  return mo >= 1 && dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? `${y}-${p2(mo)}-${p2(d)}` : ''
}
/** Jam ketikan -> "HH:mm". Menerima 10.00, 10:00, 9.5 (jam.menit), 1000. */
export function parseTime(s: string): string {
  const m = /^(\d{1,2})(?:[.:](\d{1,2}))?$/.exec(s.trim()) ?? /^(\d{2})(\d{2})$/.exec(s.trim())
  if (!m) return ''
  const h = +m[1], mi = +(m[2] ?? 0)
  return h < 24 && mi < 60 ? `${p2(h)}:${p2(mi)}` : ''
}

// Dua segmen pil (tanggal | waktu) seperti Astryx. Pemilih: tombol kalender membuka pemilih native (tanpa popover kalender buatan sendiri).
export function DateTimeInput({ label, size = 'md', value, onChange, isLabelHidden, isRequired, isDisabled, description, status, width, className }: DateTimeInputProps) {
  const id = useId()
  const { d, t } = split(value)
  const [dText, setDText] = useState(fmtDate(d))
  const [tText, setTText] = useState(fmtTime(t))
  const native = useRef<HTMLInputElement>(null)
  useEffect(() => { setDText(fmtDate(d)); setTText(fmtTime(t)) }, [d, t])
  const emit = (nd: string, nt: string) => onChange(nd ? (`${nd}T${nt || '00:00'}` as ISODateTimeString) : undefined)
  const commitDate = () => { const nd = parseDate(dText); if (dText.trim() === '') emit('', t); else if (nd) emit(nd, t); else setDText(fmtDate(d)) }
  const commitTime = () => { const nt = parseTime(tText); if (tText.trim() === '') { if (d) emit(d, '00:00') } else if (nt && d) emit(d, nt); else setTText(fmtTime(t)) }
  const enter = (commit: () => void) => (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); commit() } }
  const errId = `${id}-err`
  const seg = cn(FIELD_SKIN, 'min-w-0 flex-1', HEIGHT[size], 'bg-surface', fieldBorder(!!status), isDisabled && 'opacity-50')
  const input = 'h-5 coarse:h-full min-w-0 flex-1 bg-transparent text-secondary text-fg outline-none placeholder:text-subtle coarse:text-coarse'
  return (
    <Field size={size} label={label} htmlFor={`${id}-date`} isLabelHidden={isLabelHidden} isRequired={isRequired} description={description} errId={errId} width={width} className={className}>
      <div className="flex gap-2" data-size={size}>
        <div className={seg}>
          <button type="button" disabled={isDisabled} aria-label="Buka kalender" onClick={() => { try { native.current?.showPicker() } catch { native.current?.focus() } }} className={cn('flex shrink-0 cursor-pointer items-center justify-center rounded-ctl text-border-strong', FOCUS)}>
            <Calendar aria-hidden="true" className="size-4" />
          </button>
          <input id={`${id}-date`} role="combobox" aria-haspopup="dialog" aria-expanded="false" aria-autocomplete="none" aria-required={isRequired || undefined} aria-invalid={status ? true : undefined} aria-describedby={status ? errId : undefined} autoComplete="off" type="text" disabled={isDisabled} placeholder="Pilih tanggal" value={dText} onChange={(e) => setDText(e.target.value)} onBlur={commitDate} onKeyDown={enter(commitDate)} className={input} />
          <input ref={native} type="date" tabIndex={-1} aria-hidden="true" value={d} onChange={(e) => emit(e.target.value, t)} className="pointer-events-none absolute inset-0 opacity-0" />
        </div>
        <div className={seg}>
          <span aria-hidden="true" className="flex shrink-0 items-center justify-center text-border-strong"><Clock className="size-4" /></span>
          <input type="text" disabled={isDisabled} aria-label={`Waktu ${label}`} aria-required={isRequired || undefined} aria-invalid={status ? true : undefined} placeholder="Pilih waktu" value={tText} onChange={(e) => setTText(e.target.value)} onBlur={commitTime} onKeyDown={enter(commitTime)} className={input} />
        </div>
      </div>
      {status && (
        <div id={errId} role="alert" className="mt-2 flex items-center gap-1 rounded-ctl bg-error-muted p-2 text-hint text-on-error-muted coarse:text-secondary">
          <CircleX aria-hidden="true" className="size-4 shrink-0" />{status.message}
        </div>
      )}
    </Field>
  )
}
