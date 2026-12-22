import type { ReactNode } from 'react'
import { UserRound } from '../../icons'
import { cn } from '../../ui/cn'
import { Kbd } from '../../ui/Kbd'
import type { TwinLevel } from '../../twinLevel'
import { ToneDot } from './ToneDot'

// Pil peta bawah (gaya MAP_PILL di DigitalTwin): kapsul 32 px permukaan padat + garis rambut, tanpa bayangan.
const PILL = 'pointer-events-none flex min-h-8 max-w-full flex-wrap items-center gap-y-1 rounded-pill border border-line bg-surface px-3 py-1 text-caption text-fg-muted'

function Item({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return <li className="flex items-center gap-2 whitespace-nowrap">{mark}<span>{children}</span></li>
}

/** Legenda status peta digital twin. Kampus: + garis fiber dan tautan terganggu (showLinks). Gedung: + jumlah klien (showClients). */
export function TwinLegend({ level, showClients, showLinks }: { level: TwinLevel; showClients: boolean; showLinks?: boolean }) {
  return (
    <div role="group" aria-label="Legenda peta" className={cn(PILL, 'gap-x-4')}>
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Item mark={<ToneDot tone="ok" />}>Normal</Item>
        <Item mark={<ToneDot tone="warn" />}>Peringatan</Item>
        <Item mark={<ToneDot tone="down" />}>Mati</Item>
        <Item mark={<ToneDot tone="offline" />}>Terputus</Item>
        {level === 'kampus' && showLinks && (
          <>
            <Item mark={<span aria-hidden="true" className="w-4 shrink-0 border-t-2 border-series-primary" />}>Fiber</Item>
            <Item mark={<span aria-hidden="true" className="w-4 shrink-0 border-t-2 border-dashed border-status-warn" />}>Tautan terganggu</Item>
          </>
        )}
        {level === 'gedung' && showClients && (
          <Item mark={<UserRound aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />}>angka = klien terhubung</Item>
        )}
      </ul>
    </div>
  )
}

/** Petunjuk interaksi per level, pil di atas peta. */
export function TwinHint({ level }: { level: TwinLevel }) {
  return (
    <p role="note" className={cn(PILL, 'gap-x-1')}>
      {level === 'kampus' ? (
        <span>Klik gedung untuk lihat status, klik dua kali untuk masuk</span>
      ) : (
        <>
          <span>Klik lantai untuk isolasi,</span>
          <Kbd keys="Esc" />
          <span>naik ke Kampus</span>
        </>
      )}
    </p>
  )
}
