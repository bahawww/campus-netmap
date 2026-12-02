// Indeks item menu berikutnya yang aktif (melingkar). dir 1 = bawah, -1 = atas; dari -1 mulai dari ujung.
export function nextEnabled(enabled: boolean[], from: number, dir: 1 | -1): number {
  const n = enabled.length
  if (!n) return -1
  for (let i = 1; i <= n; i++) {
    const j = ((from < 0 ? (dir === 1 ? -1 : 0) : from) + dir * i + n * 2) % n
    if (enabled[j]) return j
  }
  return -1
}
