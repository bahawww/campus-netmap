// Permukaan padat chrome peta (panel melayang, kontrol, pil, menu): tanpa kaca dan tanpa blur (keputusan pemilik).
// Putih / permukaan gelap, satu garis rambut, bayangan lembut berlapis. Dipakai sebagai pengganti kelas global nm-map-float.
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../styles/app.stylex'

const SURFACE = 'var(--color-background-surface)'
// Gelap: andalkan terang permukaan + garis rambut, bayangan hanya pemisah tipis dari peta
const SHADOW = '0 1px 2px color-mix(in srgb, black 4%, transparent), 0 8px 32px light-dark(color-mix(in srgb, black 12%, transparent), color-mix(in srgb, black 40%, transparent))'

export const mf = stylex.create({
  float: {
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: c.border,
    borderRadius: r.card,
    boxShadow: SHADOW,
    color: c.fg,
  },
  // Permukaan padat yang bisa diklik (pil, tombol bulat)
  press: { backgroundColor: { default: SURFACE, ':hover': { default: SURFACE, [bp.hover]: c.surface2 } } },
  pill: { borderRadius: r.pill },
})
