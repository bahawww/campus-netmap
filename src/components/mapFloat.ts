// Chrome peta (panel melayang, kontrol, pil, menu): bentuk + garis rambut + bayangan lembut. Latarnya padat; pemanggil
// menambah kelas global nm-material (withClass) untuk vibrancy ala Apple (blur hanya boleh di tokens.css).
// Label 3D (labels3d.ts) tetap padat: banyak elemen, blur per label mahal.
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../styles/app.stylex'

const SURFACE = 'var(--color-background-surface)'
// Gelap: andalkan terang permukaan + garis rambut, bayangan hanya pemisah tipis dari peta
const SHADOW = 'var(--shadow-2)'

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
