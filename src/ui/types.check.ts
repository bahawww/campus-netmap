// Dicek oleh `npm run typecheck` (tsconfig.app.json mencakup src). Setiap @ts-expect-error harus benar-benar galat:
// kalau `size`/`variant`/`label` kembali opsional, tsc gagal karena direktifnya jadi "tidak terpakai".
// Objek biasa, bukan JSX, supaya tidak ikut diperiksa penjaga JSX di tests/properties.
import type { ButtonProps, IconButtonProps, ToggleButtonProps } from './index'
import type { SegmentedControl, Selector, TextInput } from './index'

const noop = () => {}
type P<T extends (p: never) => unknown> = Parameters<T>[0]

export const ok: ButtonProps = { label: 'a', variant: 'primary', size: 'md' }
// @ts-expect-error size wajib
export const b1: ButtonProps = { label: 'a', variant: 'primary' }
// @ts-expect-error variant wajib
export const b2: ButtonProps = { label: 'a', size: 'sm' }
// @ts-expect-error xl tidak ada
export const b3: ButtonProps = { label: 'a', variant: 'primary', size: 'xl' }
// @ts-expect-error label wajib pada IconButton
export const i1: IconButtonProps = { variant: 'ghost', size: 'sm', icon: null }
// @ts-expect-error size wajib pada ToggleButton
export const t1: ToggleButtonProps = { label: 'a', isPressed: true, onPressedChange: noop }
// @ts-expect-error size wajib pada SegmentedControl
export const s1: P<typeof SegmentedControl> = { label: 'a', value: 'x', onChange: noop, children: null }
// @ts-expect-error size wajib pada TextInput
export const x1: P<typeof TextInput> = { label: 'a', value: '', onChange: noop }
// @ts-expect-error size wajib pada Selector
export const e1: P<typeof Selector> = { label: 'a', value: 'x', onChange: noop, options: [] }
