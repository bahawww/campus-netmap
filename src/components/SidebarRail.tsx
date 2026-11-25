import ThemeToggle from './ThemeToggle'
import { useMemo } from 'react'
import { Activity, LogOut, PanelLeftOpen, PencilRuler, Search, SlidersHorizontal, Users } from 'lucide-react'
import { canEdit, me, useMe } from '../collab'
import { effStatus, useLive, useLiveDevices } from '../live'
import { useAnalysis } from '../analysis'
import { useMapStore, type SideTab } from '../store'
import { cx } from '../ui'
import type { Devices } from '../types'

interface SidebarRailProps {
  devices: Devices
  editing: boolean
  onExpand: () => void
  onOpenTab: (tab: SideTab) => void
  onFocusSearch: () => void
  onEnterEdit: () => void
  onPreloadEditor: () => void
}

const railBtn = 'relative flex size-9 cursor-pointer items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900'

export default function SidebarRail({ devices, editing, onExpand, onOpenTab, onFocusSearch, onEnterEdit, onPreloadEditor }: SidebarRailProps) {
  const live = useLiveDevices()
  const ok = useLive((s) => s.ok)
  const enabled = useLive((s) => s.enabled)
  const stale = useLive((s) => s.stale)
  const view = useMapStore((s) => s.view)
  const showCoverage = useMapStore((s) => s.showCoverage)
  const hl = useAnalysis((s) => s.hl)
  const role = useMe((s) => s.role)
  const myName = useMe((s) => s.name)

  const downCount = useMemo(() => devices.features.filter((f) => effStatus(f.properties, live) === 'down').length, [devices, live])
  const liveWarn = !ok || (enabled && stale)
  const toolsActive = (view === 'peta' && showCoverage) || !!hl

  return (
    <aside className="flex w-13 flex-none flex-col items-center gap-1.5 border-r border-slate-200 bg-white py-2.5 text-slate-700 max-[700px]:hidden" aria-label="Sidebar ringkas">
      <button type="button" className={railBtn} title="Tampilkan sidebar (Ctrl+\)" aria-label="Tampilkan sidebar" onClick={onExpand}>
        <PanelLeftOpen className="size-4.5" />
      </button>
      <div className="my-0.5 h-px w-6 bg-slate-200" />
      {!editing ? (
        <>
          <button type="button" className={railBtn} title="Cari & jelajah (/)" aria-label="Cari dan jelajah" onClick={onFocusSearch}>
            <Search className="size-4.5" />
          </button>
          <button type="button" className={railBtn} title="Status live" aria-label="Status live" onClick={() => onOpenTab('live')}>
            <Activity className="size-4.5" />
            {downCount > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[9px] leading-4 font-bold text-white tabular-nums">{downCount}</span>
            ) : liveWarn ? (
              <span className="absolute top-1 right-1 size-2 rounded-full bg-amber-500" />
            ) : null}
          </button>
          <button type="button" className={railBtn} title="Lapisan, analisis & laporan" aria-label="Lapisan, analisis, dan laporan" onClick={() => onOpenTab('alat')}>
            <SlidersHorizontal className="size-4.5" />
            {toolsActive && <span className="absolute top-1 right-1 size-2 rounded-full bg-primary-600" />}
          </button>
        </>
      ) : (
        <button type="button" className="relative flex size-9 cursor-pointer items-center justify-center rounded-lg bg-primary-600 text-white shadow-xs transition-colors hover:bg-primary-700" title="Buka panel editor" aria-label="Buka panel editor" onClick={onExpand}>
          <PencilRuler className="size-4.5" />
        </button>
      )}

      <div className="mt-auto flex flex-col items-center gap-1.5">
        {!editing && canEdit(role) && (
          <button type="button" className={railBtn} title="Edit peta" aria-label="Edit peta" onPointerEnter={onPreloadEditor} onFocus={onPreloadEditor} onClick={onEnterEdit}>
            <PencilRuler className="size-4.5" />
          </button>
        )}
        <a href="/account" className="flex size-8 items-center justify-center rounded-full text-xs font-bold text-white shadow-xs transition-transform hover:scale-105" style={{ background: me.color }} title={`${myName} — Akun`}>
          {(myName.trim()[0] ?? '?').toUpperCase()}
        </a>
        {role === 'admin' && (
          <a href="/admin" className={cx(railBtn, 'size-8')} title="Kelola pengguna" aria-label="Kelola pengguna">
            <Users className="size-4" />
          </a>
        )}
        <ThemeToggle className={cx(railBtn, 'size-8')} />
        <a href="/logout" className={cx(railBtn, 'size-8 hover:bg-red-50 hover:text-red-700')} title="Keluar" aria-label="Keluar">
          <LogOut className="size-4" />
        </a>
      </div>
    </aside>
  )
}
