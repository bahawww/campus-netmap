// Registry aksi editor: satu sumber untuk alat, pintasan, petunjuk, bantuan, menu klik-kanan, dan grup "Editor" di Command Palette.
// Tiap fitur mengekspor array EditorAction dari modulnya sendiri; daftarkan di ALL di bawah.
// enabled/run membaca store lewat getState() sehingga bisa dipanggil dari mana saja (menu, palette, pintasan).
import { coreActions, selActions } from './editorCoreActions'
import { splitActions } from './splitActions'
import { cableRouteActions } from './cableRouteActions'
import { layerActions } from './editorLayerActions'
import { autoNumberActions } from './autoNumberActions'
import { apPlannerActions } from './apPlannerActions'
import { inspActions } from './inspActions'
import { floorActions } from './floorActions'
import { stampActions, arrayActions } from './stampActions'
import { cablingActions } from './cablingActions'
import { toolActions } from './editorTools'
import type { Icon } from './icons'

export type ActionGroup = 'Alat' | 'Pilih' | 'Ubah' | 'Susun' | 'Ruangan' | 'Jaringan' | 'Tampilan'
// Permukaan UI tempat aksi tampil: dok alat, opsi sebaris, bilah status, menu klik-kanan, panel properti, palette Ctrl+K
export type Surface = 'dock' | 'options' | 'status' | 'menu' | 'props' | 'palette'

export interface EditorAction {
  id: string // unik, kebab-case, mis. 'room-split'
  label: string // Bahasa Indonesia, kata kerja di depan: "Belah ruangan"; satu nama per aksi, unik
  group: ActionGroup
  shortcut?: string // tampilan saja, mis. 'Ctrl+J'
  keys?: string[] // pintasan yang dijalankan dispatcher editorShortcuts.ts, format src/editorKeys.ts ('q', 'Mod+x', 'Alt+PageUp'); jangan pakai RESERVED
  keywords?: string // sinonim untuk pencarian palette
  icon?: Icon // ikon dok/palette
  hint?: string // petunjuk bilah status saat alat aktif (belum ada langkah gambar)
  surfaces: Surface[] // tempat aksi tampil; minimal satu. 'menu' = menu klik-kanan bila enabled()
  when?: 'rooms' | 'building' | 'both' // mode editor tempat aksi berlaku untuk pintasan (bawaan: both)
  enabled: () => boolean
  run: () => void
}

const ALL: EditorAction[][] = [
  coreActions, selActions, splitActions, cableRouteActions, layerActions, autoNumberActions, apPlannerActions,
  inspActions, floorActions, stampActions, arrayActions, cablingActions, toolActions,
]

export const editorActions = (): EditorAction[] => ALL.flat()
