// Kelas Tailwind bersama: satu tempat untuk gaya tombol, isian, panel, dan teks.
// Varian dipilih lewat fungsi (bukan menumpuk kelas), karena dua utility untuk properti yang sama tidak bisa diandalkan urutannya.

export const cx = (...a: (string | false | null | undefined | 0)[]) => a.filter(Boolean).join(' ')

type BtnVariant = 'default' | 'primary' | 'danger' | 'on' | 'ghost'
const BTN_BASE = 'inline-flex items-center justify-center gap-1.5 rounded-lg border font-medium whitespace-nowrap transition-colors cursor-pointer select-none disabled:cursor-default disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-500 pointer-coarse:min-h-9'
const BTN_VAR: Record<BtnVariant, string> = {
  default: 'border-slate-300 bg-white text-slate-700 shadow-xs enabled:hover:bg-slate-50 enabled:hover:border-slate-400',
  primary: 'border-primary-600 bg-primary-600 text-white shadow-xs enabled:hover:bg-primary-700 enabled:hover:border-primary-700',
  danger: 'border-red-300 bg-white text-red-700 shadow-xs enabled:hover:bg-red-50 enabled:hover:border-red-400',
  on: 'border-primary-500 bg-primary-50 text-primary-700 font-semibold shadow-xs ring-1 ring-primary-500/30',
  ghost: 'border-transparent bg-transparent text-slate-600 enabled:hover:bg-slate-100 enabled:hover:text-slate-900',
}
const BTN_SIZE = { sm: 'px-2 py-1 text-xs', md: 'px-3 py-1.5 text-sm', lg: 'px-4 py-2 text-sm' }
export const btn = (v: BtnVariant = 'default', size: keyof typeof BTN_SIZE = 'md') => cx(BTN_BASE, BTN_VAR[v], BTN_SIZE[size])

// Kontrol bundar/kotak mengambang di atas peta
export const mapBtn = 'flex items-center justify-center rounded-xl border border-slate-200 bg-white/95 text-slate-700 shadow-md backdrop-blur cursor-pointer transition-colors hover:bg-slate-50 hover:text-slate-900'
export const floating = 'rounded-xl border border-slate-200 bg-white/95 shadow-lg backdrop-blur'

const FIELD = 'min-w-0 rounded-lg border border-slate-300 bg-white text-slate-800 shadow-xs placeholder:text-slate-400 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20 disabled:bg-slate-50 disabled:text-slate-400 pointer-coarse:min-h-9'
export const input = cx(FIELD, 'w-full px-2.5 py-1.5 text-sm')
export const inputSm = cx(FIELD, 'w-full px-2 py-1 text-xs')
export const select = cx(FIELD, 'w-full px-2 py-1.5 text-sm cursor-pointer')
export const check = 'size-4 shrink-0 cursor-pointer accent-primary-600'
export const range = 'w-full cursor-pointer accent-primary-600'

// Panel kiri (sidebar)
export const panel = 'h-full w-full overflow-y-auto border-r border-slate-200 bg-white px-4 pt-3.5 pb-8 text-slate-800 max-[700px]:border-t max-[700px]:border-r-0'

// Teks
export const hint = 'text-xs leading-relaxed text-slate-500'
export const err = 'text-xs font-medium text-red-600'
export const h2 = 'mt-5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500'
export const h3 = 'mt-3 mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400'
export const label = 'mt-2 block text-xs font-medium text-slate-600 [&>input]:mt-1 [&>select]:mt-1 [&>textarea]:mt-1'
export const chk = 'my-1.5 flex items-center gap-2 text-xs text-slate-600 cursor-pointer'
export const kbd = 'rounded border border-slate-300 bg-slate-50 px-1.5 py-px font-mono text-[11px] whitespace-nowrap text-slate-700 shadow-xs'

// Tata letak
export const row = 'my-2 flex items-center gap-1.5'
export const tools = 'my-2 flex flex-wrap gap-1.5 [&>button]:flex-1'
export const grid2 = 'grid grid-cols-2 gap-x-2'

// Daftar yang bisa diklik
export const list = 'm-0 list-none p-0'
export const item = (sel = false) => cx('cursor-pointer rounded-lg px-2.5 py-2 text-sm transition-colors', sel ? 'bg-primary-50 text-primary-900 ring-1 ring-primary-200' : 'text-slate-700 hover:bg-slate-100')
export const sub = 'mt-0.5 block text-xs text-slate-500'

// Bagian lipat (details)
export const section = 'group mt-4 border-t border-slate-200 pt-3'
export const summary = 'flex cursor-pointer list-none items-center gap-1.5 text-[13px] font-semibold text-slate-700 select-none hover:text-slate-900 [&::-webkit-details-marker]:hidden before:inline-block before:text-[10px] before:text-slate-400 before:transition-transform before:content-["▶"] group-open:before:rotate-90'
export const sectionBody = 'mt-2'

// Chip filter (checkbox berlabel)
export const chip = 'inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:bg-slate-50 has-checked:border-primary-200 has-checked:bg-primary-50 has-checked:text-primary-800'

// Warna jenis perangkat
export const DEV_DOT: Record<string, string> = { router: 'bg-orange-600', switch: 'bg-blue-600', ap: 'bg-emerald-600', server: 'bg-violet-600' }
export const dot = (type: string) => cx('inline-block size-2.5 shrink-0 rounded-full', DEV_DOT[type] ?? 'bg-slate-400')

// Status UP / DOWN
export const stUp = 'font-semibold text-emerald-600'
export const stDown = 'font-semibold text-red-600'

// Tombol segmen (beberapa pilihan dalam satu bingkai)
export const seg = 'inline-flex overflow-hidden rounded-lg border border-slate-300 bg-white shadow-xs divide-x divide-slate-200'
export const segBtn = (on: boolean, tone: 'primary' | 'up' | 'down' = 'primary') =>
  cx('px-3 py-1 text-xs font-semibold cursor-pointer transition-colors', on ? (tone === 'up' ? 'bg-emerald-600 text-white' : tone === 'down' ? 'bg-red-600 text-white' : 'bg-primary-600 text-white') : 'bg-white text-slate-600 hover:bg-slate-50')

// Pegangan edit di atas peta (Marker): area sentuh diperbesar lewat ::after, layar sentuh lebih besar lagi
const H = 'relative touch-none after:absolute after:-inset-2 after:rounded-full after:content-[""] pointer-coarse:after:-inset-4'
const RING = 'shadow-[0_0_0_1px_rgb(0_0_0/0.4)]'
export const handle = {
  vertex: cx(H, RING, 'size-3.5 cursor-grab rounded-full border-2 border-orange-600 bg-white hover:scale-125'),
  mid: cx(H, RING, 'size-2.5 cursor-copy rounded-full bg-orange-200'),
  resize: cx(H, RING, 'size-3.5 cursor-nwse-resize border-2 border-white bg-primary-600 hover:scale-125'),
  rotate: cx(H, 'size-4.5 cursor-grab rounded-full border-2 border-white bg-emerald-600 hover:scale-125'),
  move: cx(H, RING, 'size-6 cursor-move rounded-full border-2 border-white bg-orange-600/55 hover:scale-125'),
  dev: cx(H, 'size-6.5 cursor-move rounded-full border-3 border-orange-600 bg-orange-600/20 hover:scale-125'),
}
