// Registry aksi editor: satu sumber untuk menu klik-kanan, grup "Editor" di Command Palette, dan bantuan.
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

export type ActionGroup = 'Pilih' | 'Ubah' | 'Susun' | 'Ruangan' | 'Jaringan' | 'Tampilan'

export interface EditorAction {
  id: string // unik, kebab-case, mis. 'room-split'
  label: string // Bahasa Indonesia, kata kerja di depan: "Potong ruangan"
  group: ActionGroup
  shortcut?: string // tampilan saja, mis. 'Ctrl+J'
  keys?: string[] // pintasan yang dijalankan dispatcher editorShortcuts.ts, format src/editorKeys.ts ('q', 'Mod+x', 'Alt+PageUp'); jangan pakai RESERVED
  keywords?: string // sinonim untuk pencarian palette
  menu?: boolean // tampil di menu klik-kanan bila enabled()
  enabled: () => boolean
  run: () => void
}

const ALL: EditorAction[][] = [
  coreActions, selActions, splitActions, cableRouteActions, layerActions, autoNumberActions, apPlannerActions,
  inspActions, floorActions, stampActions, arrayActions, cablingActions,
]

export const editorActions = (): EditorAction[] => ALL.flat()
