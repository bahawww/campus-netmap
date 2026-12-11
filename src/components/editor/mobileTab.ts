import { create } from 'zustand'

// Navbar bawah editor ponsel. null = tab Alat: peta penuh + strip alat; tab lain membuka lembar di atas navbar.
export type MobileTab = null | 'lapisan' | 'properti' | 'lainnya'
export const useMobileEdit = create<{ tab: MobileTab; setTab: (t: MobileTab) => void }>((set) => ({
  tab: null,
  setTab: (tab) => set({ tab }),
}))
