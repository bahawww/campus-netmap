// Kelas Tailwind bersama untuk elemen native yang tetap dipakai (isian editor, pencarian, datalist); tombol memakai Astryx.
import { cx } from './components/ui/cx'

export { cx }

// Warna teks yang terbaca di atas warna latar bebas (warna pengguna): hitam atau putih, mana yang kontrasnya lebih tinggi (luminans relatif WCAG)
export const textOn = (hex: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#fff'
  const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(m[1].slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff'
}

// Isian native (token peran saja): kontrol per-ketik di editor tetap native
const FIELD = 'min-w-0 w-full rounded-ctl border border-(--color-border-strong) bg-(--color-bg) text-(--color-fg) placeholder:text-(--color-subtle) transition-[background-color,border-color,color] duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none enabled:hover:border-(--color-fg)/70 focus-visible:border-(--color-accent) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:border-(--color-border) disabled:bg-(--color-surface) disabled:text-(--color-subtle) disabled:opacity-70 pointer-coarse:min-h-11 aria-invalid:border-(--color-error) aria-invalid:bg-(--color-surface-error)/30 aria-invalid:focus-visible:outline-(--color-error)'
export const floating = 'map-float'
export const input = cx(FIELD, 'h-8 px-3 text-body')
export const inputSm = cx(FIELD, 'h-7 px-2.5 text-caption')
export const select = cx(input, 'cursor-pointer')
export const check = 'size-4 shrink-0 cursor-pointer accent-(--color-accent)'
export const range = 'w-full cursor-pointer accent-(--color-accent)'

// Panel kiri (sidebar)
export const panel = 'h-full w-full overflow-y-auto border-r border-(--color-border) bg-(--color-bg) px-5 pt-4 pb-8 text-(--color-fg) max-[700px]:border-t max-[700px]:border-r-0'

// Teks
export const hint = 'text-caption leading-relaxed text-(--color-muted)'
export const err = 'text-caption font-title text-(--color-error)'
export const h2 = 'mt-5 mb-2 text-caption font-title text-(--color-fg)'
export const h3 = 'mt-3 mb-1 text-caption font-title text-(--color-muted)'
export const label = 'mt-2 block text-caption text-(--color-muted) [&>input]:mt-1 [&>select]:mt-1 [&>textarea]:mt-1'
export const chk = 'my-2 flex items-center gap-2 text-caption text-(--color-muted) cursor-pointer'
export const kbd = 'rounded-chip border border-(--color-border) bg-(--color-surface) px-2 py-px font-mono text-micro whitespace-nowrap text-(--color-fg)'

// Tata letak
export const row = 'my-2 flex items-center gap-2'
export const tools = 'my-2 flex flex-wrap gap-2 [&>button]:flex-1'
export const grid2 = 'grid grid-cols-2 gap-x-2'

// Daftar yang bisa diklik
export const list = 'm-0 list-none p-0'
export const item = (sel = false) => cx('cursor-pointer rounded-ctl px-3 py-2 text-body transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out)', sel ? 'bg-(--color-surface-accent) text-(--color-accent) ring-1 ring-(--color-accent)/30' : 'text-(--color-fg) hover:bg-(--color-surface)')
export const sub = 'mt-0.5 block text-caption text-(--color-muted)'

// Bagian lipat (details)
export const section = 'group mt-4 border-t border-(--color-border) pt-3'
export const summary = 'flex cursor-pointer list-none items-center gap-2 text-body font-title text-(--color-muted) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) select-none hover:text-(--color-fg) [&::-webkit-details-marker]:hidden before:inline-block before:text-micro before:text-(--color-subtle) before:transition-transform before:duration-(--motion-dur-fast) before:ease-(--motion-ease-out) before:content-["▶"] group-open:before:rotate-90'
export const sectionBody = 'mt-2'

// Chip filter (checkbox berlabel)
export const chip = 'inline-flex cursor-pointer items-center gap-2 rounded-ctl border border-(--color-border) bg-(--color-bg) px-3 py-1 text-caption font-title text-(--color-fg) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) has-checked:border-(--color-accent)/40 has-checked:bg-(--color-surface-accent) has-checked:text-(--color-accent)'

// Status UP / DOWN
export const stUp = 'font-title text-(--color-success)'
export const stDown = 'font-title text-(--color-error)'

// Tombol segmen (legacy helper; pemanggil utama memakai primitif <Segmented>)
export const seg = 'inline-flex gap-0.5 rounded-ctl bg-(--color-surface-2) p-0.5'
export const segBtn = (on: boolean, tone: 'primary' | 'up' | 'down' = 'primary') =>
  cx(
    'flex min-h-7 cursor-pointer items-center justify-center rounded-inset border px-3 text-caption font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out)',
    on
      ? (tone === 'up' ? 'border-(--color-border) bg-(--color-surface-success) text-(--color-success)' : tone === 'down' ? 'border-(--color-border) bg-(--color-surface-error) text-(--color-error)' : 'border-(--color-border) bg-(--color-bg) text-(--color-fg)')
      : 'border-transparent text-(--color-muted) hover:text-(--color-fg)',
  )

// Pegangan edit di atas peta (Marker): area sentuh diperbesar lewat ::after, layar sentuh lebih besar lagi
const H = 'relative touch-none after:absolute after:-inset-2 after:rounded-full after:content-[""] pointer-coarse:after:-inset-4'
const RING = 'ring-1 ring-(--color-border-strong)'
export const handle = {
  vertex: cx(H, RING, 'size-3.5 cursor-grab rounded-full border-2 border-(--color-sig-select) bg-(--color-bg) hover:scale-125'),
  mid: cx(H, RING, 'size-2.5 cursor-copy rounded-full bg-(--color-sig-select)/35'),
  resize: cx(H, RING, 'size-3.5 cursor-nwse-resize border-2 border-(--color-bg) bg-(--color-sig-select) hover:scale-125'),
  rotate: cx(H, 'size-4.5 cursor-grab rounded-full border-2 border-(--color-bg) bg-(--color-fg) hover:scale-125'),
  move: cx(H, RING, 'size-6 cursor-move rounded-full border-2 border-(--color-bg) bg-(--color-sig-select)/60 hover:scale-125'),
  dev: cx(H, 'size-6.5 cursor-move rounded-full border-3 border-(--color-sig-select) bg-(--color-sig-select)/20 hover:scale-125'),
}
