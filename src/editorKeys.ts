// Format keys: pengubah 'Mod' (Ctrl/Cmd), 'Alt', 'Shift' + satu tombol, digabung '+', mis. 'q', 'Mod+x', 'Alt+PageUp', 'F2'.
// Huruf lewat e.key (AZERTY dll. ikut tata letak, sama dengan pintasan tetap); e.code hanya bila Alt mengubah e.key
// (Mac: Alt+q = 'œ'). Angka lewat e.code (baris angka AZERTY butuh Shift).
type KeyEv = Pick<KeyboardEvent, 'code' | 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>

const MODS = ['mod', 'alt', 'shift']
export function normKey(s: string): string {
  const parts = s.split('+').filter(Boolean)
  const key = parts.pop() ?? ''
  const mods = parts.map((p) => (p.toLowerCase() === 'ctrl' || p.toLowerCase() === 'cmd' ? 'mod' : p.toLowerCase()))
  return [...MODS.filter((m) => mods.includes(m)), /^[a-z0-9]$/i.test(key) ? key.toLowerCase() : key].join('+')
}

export function matchKeys(e: KeyEv, keys: readonly string[]): boolean {
  return keys.some((k) => {
    const n = normKey(k).split('+'), key = n.pop()!
    const alnum = /^[a-z0-9]$/.test(key)
    if ((e.ctrlKey || e.metaKey) !== n.includes('mod') || e.altKey !== n.includes('alt')) return false
    // simbol (?, /, [) bisa butuh Shift tergantung tata letak: Shift tidak diperiksa
    if (!(key.length === 1 && !alnum) && e.shiftKey !== n.includes('shift')) return false
    if (/^\d$/.test(key)) return e.code === `Digit${key}`
    if (alnum) return e.key.toLowerCase() === key || (e.altKey && !/^[a-z]$/i.test(e.key) && e.code === `Key${key.toUpperCase()}`)
    return e.key.toLowerCase() === key.toLowerCase()
  })
}

const shiftToo = (ks: string[]) => ks.flatMap((k) => [k, `Shift+${k}`])
// Tombol yang dipegang penangan tetap (kasus khusus di editorShortcuts.ts, twin3dState.ts, DigitalTwin.tsx, Shell.tsx, ContextMenu.tsx), bukan registry.
// keys di registry tidak boleh memakai ini (diuji di tests/editorKeys.test.ts). Alat dan sakelar (V B P M D O T S U X F L K I, 1-4, ?, F3, F8) kini keys registry.
// Mod+Shift+v sengaja tidak masuk: kini jatuh ke tempel biasa, dicadangkan untuk "tempel di tempat".
export const RESERVED: readonly string[] = [
  ...shiftToo(['r', 'a', 'e']),
  '0', '5', '6', '7', '8', '9', '.', ',', '/', '[', ']',
  'Alt+r', 'Alt+Shift+r', 'Shift+F10', 'ContextMenu',
  ...shiftToo(['Mod+z', 'Mod+y', 'Mod+c', 'Mod+d', 'Mod+a', 'Mod+j']), 'Mod+v', 'Mod+k', 'Mod+\\',
  ...shiftToo(['Tab', 'Escape', 'Enter', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']),
]

// Pintasan aksi registry dalam format Kbd Astryx ("ctrl+j"): satu sumber untuk Properti, menu klik-kanan, dan palette
const SHORT: Record<string, string> = { delete: 'del', pageup: 'pgup', pagedown: 'pgdn' } // Kbd menulis kapital nama utuh tombol yang tak dikenalnya
export const actionKbd = (a: { shortcut?: string; keys?: string[] }) => (a.shortcut ?? a.keys?.[0])?.toLowerCase().split('+').map((k) => SHORT[k] ?? k).join('+')
