/**
 * Peninggalan sementara: tema Astryx netmap (src/themes/netmap) sudah dihapus, semua token ada di app/globals.css.
 * Modul ini hanya menjaga impor lama (src/App.tsx, halaman paritas dev) tetap terbangun tanpa CSS tema apa pun.
 * Hapus bersama impornya saat <Theme> Astryx dilepas dari src/App.tsx.
 */
import { neutralTheme } from '@astryxdesign/theme-neutral/built'

export const themes = {
  netmap: neutralTheme,
} as const
export type ThemeSlug = keyof typeof themes

export const defaultThemeSlug: ThemeSlug = 'netmap'
