import { ChevronRight, Map as MapIcon } from '../../icons'
import type { Crumb } from '../../twinLevel'

// Pil peta (gaya LocationPill di DigitalTwin): kapsul 32 px permukaan padat + garis rambut. 44 px di layar sentuh.
const PILL = 'pointer-events-auto flex h-8 coarse:h-11 max-w-full min-w-0 items-center gap-1 rounded-pill border border-line bg-surface pl-3 pr-1 text-caption text-fg'
const CRUMB_BTN = 'flex h-6 coarse:h-11 min-w-0 items-center rounded-pill px-2 text-fg-muted outline-none hover:bg-surface-hover hover:text-fg active:bg-surface-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive cursor-pointer'

/** Breadcrumb lokasi digital twin: "Kampus Polines > LTT > Lantai 1". Crumb selain yang aktif bisa diklik untuk naik level. */
export function TwinBreadcrumb({ crumbs, onNavigate }: { crumbs: Crumb[]; onNavigate: (target: Crumb['target']) => void }) {
  return (
    <nav aria-label="Lokasi peta" className={PILL}>
      <MapIcon aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />
      <ol className="flex min-w-0 items-center gap-1">
        {crumbs.map((c, i) => (
          <li key={`${c.target}-${i}`} className="flex min-w-0 items-center gap-1">
            {i > 0 && <ChevronRight aria-hidden="true" className="size-3 shrink-0 text-fg-subtle" />}
            {c.current ? (
              <span aria-current="location" className="truncate px-2 font-emphasis text-fg">{c.label}</span>
            ) : (
              <button type="button" className={CRUMB_BTN} onClick={() => onNavigate(c.target)}>
                <span className="truncate">{c.label}</span>
              </button>
            )}
          </li>
        ))}
      </ol>
    </nav>
  )
}
