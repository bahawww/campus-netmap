import { create } from 'zustand'

// Edit Yjs lokal saat offline: penghitung untuk ConnectionStatus dan kunci entitas untuk garis putus di peta. Dikosongkan saat sinkron lagi.
export const useOffline = create<{ count: number; keys: string[] }>(() => ({ count: 0, keys: [] }))

export function noteOfflineEdit(keys: string[]) {
  useOffline.setState((s) => ({ count: s.count + 1, keys: [...new Set([...s.keys, ...keys])] }))
}

export const resetOffline = () => useOffline.setState({ count: 0, keys: [] })

const warnUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
let unloadBound = false
useOffline.subscribe((s) => {
  if (typeof window === 'undefined') return
  const want = s.count > 0
  if (want && !unloadBound) window.addEventListener('beforeunload', warnUnload)
  if (!want && unloadBound) window.removeEventListener('beforeunload', warnUnload)
  unloadBound = want
})
