import { lazy, Suspense, type CSSProperties } from 'react'
import { cn } from '../ui/cn'

// Lazy: figur Hairline tidak ikut bundle awal. Kotak fallback berukuran sama supaya tata letak tidak lompat.
const FIGURES = {
  Router: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Router }))),
  Elevator: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Elevator }))),
  Query: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Query }))),
  Cabinet: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Cabinet }))),
  Branches: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Branches }))),
  Relay: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Relay }))),
  Lockers: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Lockers }))),
  Sieve: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Sieve }))),
  Hub: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Hub }))),
  Plot: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Plot }))),
  Drawer: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Drawer }))),
  Terrain: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Terrain }))),
  Rebuild: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Rebuild }))),
  Settle: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Settle }))),
  Dish: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Dish }))),
  Patch: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Patch }))),
  Terminal: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Terminal }))),
  Padlock: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Padlock }))),
  Plug: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Plug }))),
  Phosphor: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Phosphor }))),
  Loupe: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Loupe }))),
}

export type FigureName = keyof typeof FIGURES

// surface: latar tempat figur duduk (plate harus sama dengan permukaan di belakangnya). page: 200px di halaman penuh, 160px di panel.
// wideOnly: sembunyi di layar < 700px, untuk panel yang jadi lembar bawah pendek di ponsel (figur mendorong teks ke luar pandangan).
export function EmptyFigure({ name, label, page = false, surface, wideOnly = false }: { name: FigureName; label: string; page?: boolean; surface?: string; wideOnly?: boolean }) {
  const Figure = FIGURES[name]
  const style = surface ? ({ '--hairline-plate': surface } as CSSProperties) : undefined
  return (
    <div role="img" aria-label={label} className={cn('mx-auto aspect-5/4 max-w-full', page ? 'w-50' : 'w-40', wideOnly && 'phone:hidden')} style={style}>
      <Suspense fallback={<div aria-hidden="true" className="w-full h-full" />}>
        <Figure className="w-full h-full" />
      </Suspense>
    </div>
  )
}
