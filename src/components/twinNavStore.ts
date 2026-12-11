// Buka/tutup panel gedung Digital twin (opsi C), diingat per peramban (twin.nav.hidden)
import { create } from 'zustand'

const KEY = 'twin.nav.hidden'
const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
const refitMap = () => requestAnimationFrame(() => window.dispatchEvent(new Event('resize')))

// Tombol "Gedung" di topbar dan tombol tutup di panel memakai store yang sama
export const useTwinNav = create<{ hidden: boolean; setHidden: (v: boolean) => void }>()((set) => ({
  hidden: lsGet(KEY) === '1',
  setHidden: (hidden) => { lsSet(KEY, hidden ? '1' : '0'); set({ hidden }); refitMap() },
}))
