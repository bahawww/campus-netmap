// Logika murni layar dinding (/dinding), terpisah dari komponen supaya bisa dites tanpa DOM.

// ?rotasi=N (detik) dari query string; bawaan 30, dibatasi 5..3600 supaya tidak berkedip atau macet
export function rotasiDetik(search: string) {
  const n = Number(new URLSearchParams(search).get('rotasi'))
  return Number.isFinite(n) && n > 0 ? Math.min(3600, Math.max(5, Math.round(n))) : 30
}

// Data basi: belum pernah diperbarui, atau sudah lebih dari 3x interval polling
export const dataBasi = (at: number | undefined, now: number, pollMs: number) => !at || now - at > 3 * pollMs
