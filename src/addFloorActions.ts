import { create } from 'zustand'

// Tombol "+" di segmen lantai (atas kiri) meminta formulir Tambah lantai di Properti: Properti membukanya/memfokuskannya lalu memanggil clear()
export const useAddFloorOpen = create<{ want: boolean; request: () => void; clear: () => void }>((set) => ({
  want: false,
  request: () => set({ want: true }),
  clear: () => set({ want: false }),
}))
