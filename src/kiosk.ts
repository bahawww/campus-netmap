// Logika murni layar dinding (/dinding), terpisah dari komponen supaya bisa dites tanpa DOM.

export type KioskTone = 'success' | 'warning' | 'error' | 'neutral'
export type BuildingHealth = 'online' | 'warning' | 'down' | 'unknown'
export type AlarmCardState = 'open' | 'ack' | 'suppressed'

// ?rotasi=N (detik) dari query string; bawaan 30, dibatasi 5..3600 supaya tidak berkedip atau macet
export function rotasiDetik(search: string) {
  const n = Number(new URLSearchParams(search).get('rotasi'))
  return Number.isFinite(n) && n > 0 ? Math.min(3600, Math.max(5, Math.round(n))) : 30
}

// Data basi: belum pernah diperbarui, atau sudah lebih dari 3x interval polling
export const dataBasi = (at: number | undefined, now: number, pollMs: number) => !at || now - at > 3 * pollMs

// Pemetaan satu warna status per kartu gedung (tint surface-* + teks status)
export function buildingCardMeta(health: BuildingHealth): { tone: KioskTone; label: string } {
  switch (health) {
    case 'online':
      return { tone: 'success', label: 'Normal' }
    case 'warning':
      return { tone: 'warning', label: 'Sebagian mati' }
    case 'down':
      return { tone: 'error', label: 'Mati' }
    case 'unknown':
      return { tone: 'neutral', label: 'Tak diketahui' }
    default: {
      const _exhaustive: never = health
      return _exhaustive
    }
  }
}

// Pemetaan satu warna status per kartu alarm aktif
export function alarmCardMeta(state: AlarmCardState): { tone: KioskTone; label: string } {
  switch (state) {
    case 'open':
      return { tone: 'error', label: 'Terbuka' }
    case 'ack':
      return { tone: 'warning', label: 'Ditangani' }
    case 'suppressed':
      return { tone: 'neutral', label: 'Diredam' }
    default: {
      const _exhaustive: never = state
      return _exhaustive
    }
  }
}

// Warna kartu rasio (perangkat online, gedung normal): semua sehat -> success, sebagian -> warning, nol -> error
export function ratioCardTone(healthy: number, total: number): KioskTone {
  if (total <= 0) return 'neutral'
  if (healthy >= total) return 'success'
  if (healthy > 0) return 'warning'
  return 'error'
}

// Warna kartu hitungan gangguan (perangkat mati, alarm terbuka): >0 -> error, 0 terpantau -> success
export function alertCountTone(count: number, hasMonitored: boolean): KioskTone {
  if (count > 0) return 'error'
  return hasMonitored ? 'success' : 'neutral'
}

// Figur Hub hanya tampil bila semua perangkat terpantau sehat; satu perangkat mati atau data basi langsung mencabutnya
export const semuaSehat = (p: { monitored: number; down: number; openAlarms: number; basi: boolean }) =>
  p.monitored > 0 && p.down === 0 && p.openAlarms === 0 && !p.basi
