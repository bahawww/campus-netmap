import { create } from 'zustand'

// Saat mengedit, sidebar aplikasi dipaksa jadi rail ikon. Berdiri sendiri supaya Shell (chunk utama) tidak menarik editorStore.
export const useEditRail = create<{ on: boolean }>(() => ({ on: false }))
