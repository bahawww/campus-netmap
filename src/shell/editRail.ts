import { create } from 'zustand'

// Saat mengedit, sidebar aplikasi dipaksa jadi rail ikon (on) dan navbar bawah ponsel disembunyikan (phone: editor punya navbar sendiri). Berdiri sendiri supaya Shell (chunk utama) tidak menarik editorStore.
export const useEditRail = create<{ on: boolean; phone: boolean; right: boolean }>(() => ({ on: false, phone: false, right: true }))
