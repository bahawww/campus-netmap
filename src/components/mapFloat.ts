// Chrome peta (panel melayang, kontrol, pil, menu): bentuk + garis rambut + bayangan lembut. Latarnya padat; pemanggil
// menambah kelas nm-material untuk vibrancy ala Apple (blur hanya boleh di tokens.css).
// Label 3D (labels3d.ts) tetap padat: banyak elemen, blur per label mahal.
// FLOAT = kartu, FLOAT_PILL = pil. Tanpa latar: tambah 'nm-material' (vibrancy) atau 'bg-surface' (padat),
// jangan dua-duanya (sama-sama background-color di layer utilities). Radius sudah di dalam, jangan menambah rounded-*.
export const FLOAT = 'border border-line rounded-card shadow-popover text-fg'
export const FLOAT_PILL = 'border border-line rounded-pill shadow-popover text-fg'
