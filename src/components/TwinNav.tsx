// Panel gedung (opsi C, hanya Digital twin di desktop): pohon gedung dan lantai, dan lapisan peta, di samping rail sidebar.
// Di ponsel tidak dipakai: navigasi ponsel tetap seperti sekarang (bottom sheet DevicePanel).
import { useMemo, useState } from 'react'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { Building2, ChevronDown, ChevronRight, Layers, PanelLeftClose, Search } from '../icons'
import { countStatus, useLiveDevices } from '../live'
import { useMapStore } from '../store'
import { usePinUi } from '../pins'
import { deviceTypeLabel } from '../labels'
import { check, cx, hint } from '../ui'
import type { Data } from '../dataStore'
import type { DeviceType } from '../types'
import { useTwinNav } from './twinNavStore'

// Tombol di aksi halaman (desktop): membuka lagi panel gedung yang ditutup
export function TwinNavToggle() {
  const hidden = useTwinNav((s) => s.hidden)
  const setHidden = useTwinNav((s) => s.setHidden)
  return (
    <ToggleButton
      label="Gedung"
      size="sm"
      isPressed={!hidden}
      tooltip={hidden ? 'Tampilkan panel gedung, lantai, dan lapisan peta' : 'Sembunyikan panel gedung'}
      icon={<Building2 aria-hidden="true" className="size-4 shrink-0" />}
      onPressedChange={() => setHidden(!hidden)}
    />
  )
}

const TYPES: DeviceType[] = ['router', 'switch', 'ap', 'server']
const row = 'flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-ctl px-2 text-left text-body transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2'
const rowState = (on: boolean) => (on ? 'bg-(--color-surface-accent) font-title text-(--color-accent)' : 'text-(--color-fg) hover:bg-(--color-surface)')

function Down({ n }: { n: number }) {
  if (!n) return null
  return <span className="ml-auto shrink-0 text-caption font-title text-(--color-error) tabular-nums">{n}<span className="sr-only"> mati</span></span>
}

export default function TwinNav({ data }: { data: Data }) {
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const setBuilding = useMapStore((s) => s.setBuilding)
  const setLevel = useMapStore((s) => s.setLevel)
  const view = useMapStore((s) => s.view)
  const showLinks = useMapStore((s) => s.showLinks)
  const showLabels = useMapStore((s) => s.showLabels)
  const toggleView = useMapStore((s) => s.toggleView)
  const showCoverage = useMapStore((s) => s.showCoverage)
  const setCoverage = useMapStore((s) => s.setCoverage)
  const types = useMapStore((s) => s.types)
  const toggleType = useMapStore((s) => s.toggleType)
  const showPins = usePinUi((s) => s.showPins)
  const toggleShowPins = usePinUi((s) => s.toggleShowPins)
  const setHidden = useTwinNav((s) => s.setHidden)
  const live = useLiveDevices()
  const [q, setQ] = useState('')
  // Gedung yang dibuka di pohon; gedung aktif selalu terbuka
  const [open, setOpen] = useState<Record<string, boolean>>({})

  // Jumlah perangkat mati per gedung dan per lantai (status live atau data)
  const down = useMemo(() => {
    const byB: Record<string, number> = {}, byF: Record<string, number> = {}
    const props = data.devices.features.map((f) => f.properties)
    for (const b of data.buildings) {
      const ds = props.filter((p) => p.building === b.id)
      byB[b.id] = countStatus(ds, live).down
      for (const fl of b.floors) byF[`${b.id}:${fl.level}`] = countStatus(ds.filter((p) => p.level === fl.level), live).down
    }
    return { byB, byF, all: countStatus(props, live).down }
  }, [data.devices, data.buildings, live])

  const term = q.trim().toLowerCase()
  const list = term ? data.buildings.filter((b) => b.name.toLowerCase().includes(term) || b.floors.some((f) => f.name.toLowerCase().includes(term))) : data.buildings

  const pick = (id: string, lv?: number) => {
    if (id !== buildingId) setBuilding(id)
    if (lv !== undefined) setLevel(lv)
    if (id) setOpen((o) => ({ ...o, [id]: true }))
  }

  return (
    <aside aria-label="Gedung dan lapisan peta" className="flex w-62 flex-none flex-col border-r border-(--color-border) bg-(--color-bg)">
      <div className="flex items-center gap-2 px-3 pt-3 pb-2">
        <h2 className="min-w-0 flex-1 truncate font-title text-body text-(--color-fg)">Gedung dan lapisan</h2>
        <IconButton label="Tutup panel gedung" variant="ghost" size="sm" icon={<PanelLeftClose aria-hidden="true" className="size-4" />} onClick={() => setHidden(true)} />
      </div>
      <div className="px-3 pb-2">
        <label className="flex h-8 items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-surface) px-2 text-caption text-(--color-muted) focus-within:border-(--color-accent)">
          <Search aria-hidden="true" className="size-4 shrink-0" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Saring gedung atau lantai"
            aria-label="Saring gedung atau lantai"
            className="min-w-0 flex-1 bg-transparent text-body text-(--color-fg) outline-none placeholder:text-(--color-subtle)"
          />
        </label>
      </div>
      <div className="scroll-fade-y min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <p className="px-2 pt-2 pb-1 text-caption text-(--color-muted)">Gedung dan lantai</p>
        <ul className="flex flex-col gap-0.5">
          {!term && (
            <li>
              <button type="button" className={cx(row, rowState(!buildingId))} aria-current={!buildingId ? 'true' : undefined} onClick={() => pick('')}>
                <span className="size-4 shrink-0" />
                <Building2 aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 truncate">Semua gedung</span>
                <Down n={down.all} />
              </button>
            </li>
          )}
          {list.map((b) => {
            const active = b.id === buildingId
            const expanded = !!term || active || !!open[b.id]
            const Chev = expanded ? ChevronDown : ChevronRight
            return (
              <li key={b.id}>
                <div className="flex items-center">
                  <button
                    type="button"
                    className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-chip text-(--color-muted) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent)"
                    aria-label={`${expanded ? 'Tutup' : 'Buka'} lantai ${b.name}`}
                    aria-expanded={expanded}
                    onClick={() => setOpen((o) => ({ ...o, [b.id]: !expanded }))}
                  >
                    <Chev aria-hidden="true" className="size-4" />
                  </button>
                  <button type="button" className={cx(row, 'min-w-0 flex-1 pl-1', rowState(active))} aria-current={active ? 'true' : undefined} title={b.name} onClick={() => pick(b.id)}>
                    <Building2 aria-hidden="true" className="size-4 shrink-0" />
                    <span className="min-w-0 truncate">{b.name}</span>
                    <Down n={down.byB[b.id]} />
                  </button>
                </div>
                {expanded && b.floors.length > 0 && (
                  <ul className="flex flex-col gap-0.5 pl-8">
                    {b.floors.map((f) => {
                      const on = active && f.level === level
                      return (
                        <li key={f.level}>
                          <button type="button" className={cx(row, 'min-h-7', rowState(on))} aria-current={on ? 'true' : undefined} onClick={() => pick(b.id, f.level)}>
                            <span className="min-w-0 truncate">{f.name.trim()}</span>
                            <Down n={down.byF[`${b.id}:${f.level}`]} />
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
          {term && !list.length && <li className={cx(hint, 'px-2 py-1')}>Tidak ada gedung yang cocok.</li>}
        </ul>

        <p className="mt-3 flex items-center gap-2 px-2 pt-2 pb-1 text-caption text-(--color-muted)"><Layers aria-hidden="true" className="size-4 shrink-0" />Lapisan peta</p>
        {view !== 'peta' ? (
          <p className={cx(hint, 'px-2')}>Lapisan peta aktif di tampilan Peta.</p>
        ) : (
          <div className="flex flex-col">
            <Check label="Kabel" on={showLinks} onChange={() => toggleView('showLinks')} />
            <Check label="Label" on={showLabels} onChange={() => toggleView('showLabels')} />
            <Check label="Pin isu" on={showPins} onChange={toggleShowPins} />
            <Check label="Coverage WiFi" on={showCoverage} onChange={() => setCoverage(!showCoverage)} note={showCoverage && !buildingId ? 'Pilih gedung dulu' : undefined} />
            <p className="px-2 pt-2 pb-1 text-caption text-(--color-muted)">Jenis perangkat</p>
            {TYPES.map((t) => <Check key={t} label={deviceTypeLabel(t)} on={types[t]} onChange={() => toggleType(t)} />)}
          </div>
        )}
      </div>
    </aside>
  )
}

function Check({ label, on, onChange, note }: { label: string; on: boolean; onChange: () => void; note?: string }) {
  return (
    <label className="flex min-h-7 cursor-pointer items-center gap-2 rounded-ctl px-2 text-body text-(--color-fg) hover:bg-(--color-surface)">
      <input type="checkbox" className={check} checked={on} onChange={onChange} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {note && <span className="shrink-0 text-caption text-(--color-muted)">{note}</span>}
    </label>
  )
}
