import type { EditorAction } from './editorActions'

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
// Tombol yang sudah dipegang penangan tetap (editorShortcuts.ts, twin3dState.ts, DigitalTwin.tsx, Shell.tsx, ContextMenu.tsx).
// keys di registry tidak boleh memakai ini (diuji di tests/editorKeys.test.ts).
// Mod+Shift+v sengaja tidak masuk: kini jatuh ke tempel biasa, dicadangkan untuk "tempel di tempat".
export const RESERVED: readonly string[] = [
  ...shiftToo(['v', 'b', 'p', 'm', 'd', 'o', 't', 's', 'u', 'x', 'f', 'l', 'k', 'r', 'a', 'e']),
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '.', ',', '?', '/', '[', ']',
  'Alt+r', 'Alt+Shift+r', 'F3', 'F8', 'Shift+F10', 'ContextMenu',
  ...shiftToo(['Mod+z', 'Mod+y', 'Mod+c', 'Mod+d', 'Mod+a', 'Mod+j']), 'Mod+v', 'Mod+k', 'Mod+\\',
  ...shiftToo(['Tab', 'Escape', 'Enter', 'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']),
]

// Daftar statis bantuan memakai ringkasan "Ctrl+C / V / D": token tanpa pengubah mewarisi pengubah token pertama
const expand = (k: string) => {
  const t = k.split(' / ').map((x) => x.trim()), pre = t[0].includes('+') ? t[0].slice(0, t[0].lastIndexOf('+') + 1) : ''
  return t.map((x, i) => (i && !x.includes('+') ? pre + x : x))
}
// Baris bantuan untuk aksi registry yang shortcut-nya belum tercantum di daftar statis
export function extraShortcuts(actions: readonly EditorAction[], staticKeys: readonly string[]): [string, string][] {
  const have = new Set(staticKeys.flatMap(expand).map(normKey))
  return actions.filter((a) => a.shortcut && !have.has(normKey(a.shortcut))).map((a) => [a.shortcut!, a.label])
}
