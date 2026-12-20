// Pegangan edit di atas peta (Marker): area sentuh diperbesar lewat ::after, layar sentuh lebih besar lagi.
// Kelas pegangan edit peta. mid tidak membesar saat hover.
const BASE = 'relative touch-none after:absolute after:-inset-2 coarse:after:-inset-4 after:rounded-pill'
const HOVER = 'hover:scale-125'
const RING = 'ring-1 ring-line-strong'
export const HANDLE_VERTEX = `${BASE} ${HOVER} ${RING} h-3.5 w-3.5 cursor-grab rounded-pill border-2 border-sig-select bg-canvas`
export const HANDLE_MID = `${BASE} ${RING} h-2.5 w-2.5 cursor-copy rounded-pill bg-sig-select/35`
export const HANDLE_RESIZE = `${BASE} ${HOVER} ${RING} h-3.5 w-3.5 cursor-nwse-resize border-2 border-canvas bg-sig-select`
