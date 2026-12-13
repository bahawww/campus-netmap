export type ConnectionTone = 'success' | 'warning' | 'error' | 'neutral'

// F5: satu sumber status koneksi dan mode data. Chip header, popover, badge peta, dan teks
// pembaca layar membaca dari sini, jadi label yang terlihat selalu sama dengan yang dibacakan.
export type ConnectionKey = 'checking' | 'offline' | 'delayed' | 'demo' | 'live'

export interface ConnectionInput {
  summaryKnown: boolean
  dummy: boolean
  metricsError: boolean
  liveEnabled: boolean
  liveOk: boolean
  liveStale: boolean
  collab: 'online' | 'connecting' | 'offline' | string
  waited: boolean
}

export interface ConnectionState {
  key: ConnectionKey
  label: string
  tone: ConnectionTone
  description: string
  // Label pendek untuk layar sempit; selalu bagian dari label penuh agar nama aksesibel tetap memuatnya (WCAG 2.5.3)
  short: string
}

export const CONNECTION: Record<ConnectionKey, Omit<ConnectionState, 'key'>> = {
  checking: { label: 'Memeriksa', short: 'Memeriksa', tone: 'neutral', description: 'Memeriksa koneksi ke server' },
  offline: { label: 'Offline', short: 'Offline', tone: 'error', description: 'Tidak tersambung ke server, data bisa tertinggal' },
  delayed: { label: 'Tertunda', short: 'Tertunda', tone: 'warning', description: 'Status perangkat belum diperbarui sesuai jadwal' },
  demo: { label: 'Data contoh', short: 'Contoh', tone: 'neutral', description: 'Data contoh, tidak dari perangkat asli' },
  live: { label: 'Live', short: 'Live', tone: 'success', description: 'Data langsung dari perangkat' },
}

export function connectionState(i: ConnectionInput): ConnectionState {
  const offline = i.metricsError || (i.liveEnabled && !i.liveOk) || i.collab === 'offline'
  let key: ConnectionKey
  if (offline) key = 'offline'
  else if (i.liveEnabled && i.liveStale) key = 'delayed'
  else if (!i.summaryKnown && !i.waited) key = 'checking'
  else if (i.dummy) key = 'demo'
  else key = 'live'
  return { key, ...CONNECTION[key] }
}

