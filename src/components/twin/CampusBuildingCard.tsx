import { AlertTriangle, Building2, ChevronRight, LogIn, X } from '../../icons'
import { Button } from '../../ui/Button'
import { IconButton } from '../../ui/IconButton'
import { Kbd } from '../../ui/Kbd'
import { cn } from '../../ui/cn'
import { TONE_WORD, type TwinTone } from '../../twinLevel'
import { TONE_TEXT, TONE_TILE, ToneDot } from './ToneDot'

export interface CampusCardFloor { level: number; name: string; text: string; tone: TwinTone; /** Jumlah perangkat pada nada itu, mis. 6 mati. */ count?: number }
export interface CampusBuildingCardProps {
  /** Kode gedung, mis. "SB". */
  code: string
  /** Lantai, tertinggi lebih dulu. */
  floors: CampusCardFloor[]
  devices: number
  alarms: number
  /** Baris utama, mis. { tone: 'down', word: 'Mati', text: 'Switch 3 sejak 14.27' }. */
  headline: { tone: TwinTone; word: string; text: string } | null
  /** Paling banyak 3, mis. AP terputus 4, Klien tanpa Wi-Fi 96. */
  stats?: { label: string; value: string }[]
  /** panel = kartu melayang kanan (desktop); sheet = isi penuh lebar untuk bottom sheet ponsel. */
  variant: 'panel' | 'sheet'
  onEnter: () => void
  onOpenAlarm?: () => void
  onClose: () => void
  onFloor: (level: number) => void
}

const ROOT: Record<CampusBuildingCardProps['variant'], string> = {
  panel: 'pointer-events-auto w-80 max-w-full rounded-card border border-line bg-surface p-4 shadow-popover',
  sheet: 'w-full gap-3 px-4 pb-4',
}
const FLOOR_BTN = 'flex min-h-10 coarse:min-h-11 w-full items-center gap-3 rounded-inset px-2 text-left text-caption outline-none cursor-pointer hover:bg-surface-hover active:bg-surface-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive'

const FLOOR_CHIP = 'flex h-14 min-w-14 cursor-pointer flex-col items-center justify-center rounded-control border border-line bg-surface px-3 outline-none active:bg-surface-active focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive'

/** Kartu status gedung di level Kampus (gedung dipilih dengan satu klik). Presentasional: semua data lewat props. */
export function CampusBuildingCard({ code, floors, devices, alarms, headline, stats, variant, onEnter, onOpenAlarm, onClose, onFloor }: CampusBuildingCardProps) {
  const tone: TwinTone = headline?.tone ?? (floors.find((f) => f.tone === 'down') ? 'down' : floors.find((f) => f.tone === 'warn') ? 'warn' : floors.length ? 'ok' : 'empty')
  const shown = (stats ?? []).slice(0, 3)
  const sheet = variant === 'sheet'
  const canAlarm = !!onOpenAlarm && alarms > 0
  return (
    <section role="region" aria-label={`Status gedung ${code}`} className={cn('flex flex-col gap-4 text-fg', ROOT[variant])}>
      <header className="flex items-start gap-3">
        <span aria-hidden="true" data-tone={tone} className={cn('flex size-10 shrink-0 items-center justify-center rounded-control', TONE_TILE[tone])}>
          <Building2 className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex items-baseline gap-2 text-body">
            <span className="truncate font-emphasis">{code}</span>
            <span className="text-fg-muted">Gedung</span>
          </h2>
          <p className="text-caption text-fg-muted tabular-nums">{floors.length} lantai, {devices} perangkat, {alarms} alarm terbuka</p>
        </div>
        <IconButton label="Tutup" size="sm" variant="ghost" icon={<X aria-hidden="true" className="size-4 shrink-0" />} onClick={onClose} />
      </header>

      {headline && (
        <p className="flex items-center gap-2 text-body">
          <ToneDot tone={headline.tone} />
          <span className={cn('font-emphasis', TONE_TEXT[headline.tone])}>{headline.word || TONE_WORD[headline.tone]}</span>
          <span className="min-w-0 truncate text-fg-muted">{headline.text}</span>
        </p>
      )}

      {!sheet && shown.length > 0 && (
        <dl className={cn('grid gap-2', shown.length === 1 ? 'grid-cols-1' : shown.length === 2 ? 'grid-cols-2' : 'grid-cols-3')}>
          {shown.map((s) => (
            <div key={s.label} className="flex min-w-0 flex-col gap-1 rounded-inset bg-surface-subtle px-3 py-2">
              <dt className="text-caption text-fg-muted">{s.label}</dt>
              <dd className="text-body font-emphasis tabular-nums">{s.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {sheet && floors.length > 0 && (
        // Ponsel: satu baris nomor lantai yang digeser, bukan daftar setinggi layar
        <ul aria-label="Lantai" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {floors.map((f) => (
            <li key={f.level} className="shrink-0">
              <button type="button" aria-label={`${f.name}: ${f.text}`} className={FLOOR_CHIP} onClick={() => onFloor(f.level)}>
                <span className="text-body font-emphasis tabular-nums">{f.level + 1}</span>
                <span className={cn('text-caption whitespace-nowrap tabular-nums', f.tone === 'down' || f.tone === 'warn' ? TONE_TEXT[f.tone] : 'text-fg-muted')}>{f.count ? `${f.count} ${TONE_WORD[f.tone].toLowerCase()}` : f.tone === 'empty' ? 'Kosong' : 'Normal'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {!sheet && floors.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="px-2 text-caption text-fg-muted">Lantai</h3>
          <ul className="flex flex-col">
            {floors.map((f) => (
              <li key={f.level}>
                <button type="button" className={FLOOR_BTN} onClick={() => onFloor(f.level)}>
                  <ToneDot tone={f.tone} />
                  <span className="shrink-0 font-emphasis">{f.name}</span>
                  <span className={cn('min-w-0 flex-1 truncate', f.tone === 'down' || f.tone === 'warn' ? TONE_TEXT[f.tone] : 'text-fg-muted')}>{f.text}</span>
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex gap-2">
        <Button label="Masuk gedung" size={sheet ? 'lg' : 'md'} variant="primary" icon={<LogIn aria-hidden="true" className="size-4 shrink-0" />} className="flex-1" onClick={onEnter} />
        {canAlarm && <Button label="Buka alarm" size={sheet ? 'lg' : 'md'} variant="secondary" icon={<AlertTriangle aria-hidden="true" className="size-4 shrink-0" />} className="flex-1" onClick={onOpenAlarm} />}
      </div>

      {!sheet && <p className="flex flex-wrap items-center gap-1 text-caption text-fg-muted">
        <span>Atau klik dua kali gedungnya, lalu</span>
        <Kbd keys="Esc" />
        <span>untuk kembali</span>
      </p>}
    </section>
  )
}
