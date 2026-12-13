// Helper jembatan: cx untuk kelas global nm-*, textOn untuk warna teks di atas warna bebas pengguna.
import { cx } from './cx'

export { cx }

// Warna teks yang terbaca di atas warna latar bebas (warna pengguna): hitam atau putih, mana yang kontrasnya lebih tinggi (luminans relatif WCAG)
export const textOn = (hex: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#fff'
  const [r, g, b] = [0, 2, 4].map((i) => { const c = parseInt(m[1].slice(i, i + 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff'
}
