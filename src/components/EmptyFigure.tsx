import { lazy, Suspense, type CSSProperties } from 'react'
import { cx } from './ui/cx'

// Lazy: figur Hairline tidak ikut bundle awal. Kotak fallback berukuran sama supaya tata letak tidak lompat.
const FIGURES = {
  Router: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Router }))),
  Elevator: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Elevator }))),
  Query: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Query }))),
  Cabinet: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Cabinet }))),
  Branches: lazy(() => import('@lucasmarkes/hairline/react').then((m) => ({ default: m.Branches }))),
}

export type FigureName = keyof typeof FIGURES

// surface: latar tempat figur duduk (plate harus sama dengan permukaan di belakangnya). page: 200px di halaman penuh, 160px di panel.
export function EmptyFigure({ name, label, page = false, surface }: { name: FigureName; label: string; page?: boolean; surface?: string }) {
  const Figure = FIGURES[name]
  const box = cx('mx-auto aspect-[5/4] max-w-full', page ? 'w-50' : 'w-40')
  const style = surface ? ({ '--hairline-plate': surface } as CSSProperties) : undefined
  return (
    <div role="img" aria-label={label} className={box} style={style}>
      <Suspense fallback={<div aria-hidden="true" className="size-full" />}>
        <Figure className="size-full" />
      </Suspense>
    </div>
  )
}
