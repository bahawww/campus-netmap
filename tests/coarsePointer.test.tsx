/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal, unstubAllGlobals } from './helpers/jestCompat'
import { cleanup, renderHook } from '@testing-library/react'
import { hitSizes } from '../src/components/mapPick'
import { useCoarsePointer } from '../src/splitNav'

// matchMedia palsu: hanya '(pointer: coarse)' yang dibuat cocok dengan nilai `coarse`
const mockPointer = (coarse: boolean) =>
  stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)' && coarse, media: q, addEventListener: () => {}, removeEventListener: () => {} }))

afterEach(() => {
  cleanup()
  unstubAllGlobals()
})

describe('hitSizes (area sentuh peta)', () => {
  it('layar sentuh memakai area lama yang besar: perangkat 16, kabel 2D 22, kabel 3D 8 px', () => {
    expect(hitSizes(true)).toEqual({ device: 16, link: 22, cable: 8 })
  })

  it('mouse tetap presisi: perangkat 10, kabel 2D 12, kabel 3D 4 px', () => {
    expect(hitSizes(false)).toEqual({ device: 10, link: 12, cable: 4 })
  })
})

describe('useCoarsePointer', () => {
  it('true bila pointer utama kasar (layar sentuh)', () => {
    mockPointer(true)
    expect(renderHook(() => useCoarsePointer()).result.current).toBe(true)
  })

  it('false bila pointer utama halus (mouse), termasuk laptop layar sentuh', () => {
    mockPointer(false)
    expect(renderHook(() => useCoarsePointer()).result.current).toBe(false)
  })

  it('hasilnya memilih area sentuh lewat hitSizes', () => {
    mockPointer(true)
    const { result } = renderHook(() => hitSizes(useCoarsePointer()))
    expect(result.current.device).toBe(16)
  })
})
