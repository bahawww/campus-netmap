import { create } from 'zustand'
import type { Icon } from '../icons'

// Saat mengedit, sidebar aplikasi dipaksa jadi rail ikon (on) dan navbar bawah ponsel disembunyikan (phone: editor punya navbar sendiri). Berdiri sendiri supaya Shell (chunk utama) tidak menarik editorStore.
export const useEditRail = create<{ on: boolean; phone: boolean; right: boolean }>(() => ({ on: false, phone: false, right: true }))

export interface PaletteEditorAction {
  id: string
  label: string
  group: string
  keywords?: string
  icon?: Icon
  shortcut?: string
  run: () => void
}

let editorPaletteProvider: (() => PaletteEditorAction[]) | null = null

export const setEditorPaletteProvider = (fn: (() => PaletteEditorAction[]) | null) => {
  editorPaletteProvider = fn
}

export const getEditorPaletteActions = (): PaletteEditorAction[] => editorPaletteProvider?.() ?? []
