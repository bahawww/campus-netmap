// Chrome peta (panel melayang, kontrol, pil, menu): bentuk + garis rambut + bayangan lembut. Latarnya padat; pemanggil
// menambah kelas global nm-material (withClass) untuk vibrancy ala Apple (blur hanya boleh di tokens.css).
// Label 3D (labels3d.ts) tetap padat: banyak elemen, blur per label mahal.
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../styles/app.stylex'

const SURFACE = 'var(--color-background-surface)'
// Gelap: andalkan terang permukaan + garis rambut, bayangan hanya pemisah tipis dari peta
const SHADOW = 'var(--shadow-2)'

// Padanan Tailwind (Fase 3): float = kartu, floatPill = pil. Tanpa latar: tambah 'nm-material' (vibrancy) atau 'bg-surface' (padat),
// jangan dua-duanya (sama-sama background-color di layer utilities). Radius sudah di dalam, jangan menambah rounded-*.
export const FLOAT = 'border border-hairline rounded-card shadow-2 text-fg'
export const FLOAT_PILL = 'border border-hairline rounded-pill shadow-2 text-fg'

// transisi Fase 4: hapus mf (masih dipakai berkas di slice lain)
export const mf = stylex.create({
  float: {
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'var(--hairline)',
    borderRadius: r.card,
    boxShadow: SHADOW,
    color: c.fg,
  },
  // Permukaan padat yang bisa diklik (pil, tombol bulat)
  press: { backgroundColor: { default: SURFACE, ':hover': { default: SURFACE, [bp.hover]: c.surface2 } } },
  pill: { borderRadius: r.pill },
})
