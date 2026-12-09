import { create } from 'zustand'

// Permintaan buka formulir "Tambah lantai" (tombol + segmen lantai): Properti membuka formulir sebaris lalu mengosongkan flag
export const useAddFloor = create<{ want: boolean; open: () => void; clear: () => void }>((set) => ({
  want: false,
  open: () => set({ want: true }),
  clear: () => set({ want: false }),
}))
