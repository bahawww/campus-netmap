import { undoManager, useUndo } from './collab'
import { mPerDeg, pointBox, snapTol, type Box, type Guide, type Pt } from './geo'
import { spacingGuides } from './guides'
import { unit } from './format'
import { alignTargets, mods, useEditor } from './editorStore'

// Seret lambat menulis tiap frame; captureTimeout 500 ms memecahnya jadi beberapa langkah undo.
// Selama seretan: timeout tak terhingga (satu langkah), lalu dipulihkan di setiap jalan keluar.
let prev: number | null = null
let added: unknown[] = []
const onAdded = (e: { stackItem: unknown; type: 'undo' | 'redo' }) => { if (e.type === 'undo') added.push(e.stackItem) }
const onBlur = () => endDragUndo()
const onVis = () => { if (document.hidden) endDragUndo() }
// Seret handle (marker): angka jangan sampai ke pintasan alat (1–4 = perangkat); Esc = batal. Seret badan di MapView menangkap lebih dulu.
// Isian (rename, IP, palet) tidak pernah ditahan: kurung yang tertinggal tidak boleh mematikan ketikan.
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))
const onKey = (e: KeyboardEvent) => {
  if (typeof HTMLElement !== 'undefined' && typing(e.target)) return
  if (e.key === 'Escape') { e.stopImmediatePropagation(); endDragUndo(true); return } // jangan ikut mengosongkan pilihan
  if (/^[0-9.,xXaA-]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopImmediatePropagation() }
}
// Lepas di mana saja menutup kurung, juga bila handle hilang di tengah seretan (dragend marker tidak pernah datang).
// Bubble di window: dragend marker (document) dan end() MapView terdaftar lebih dulu, jadi tetap jalan di dalam kurung.
const onUp = () => endDragUndo()
const UPS = ['mouseup', 'touchend', 'touchcancel'] as const
export const dragUndoOpen = () => prev !== null

export function beginDragUndo() {
  if (prev !== null) return
  prev = undoManager.captureTimeout
  added = []
  undoManager.stopCapturing() // edit sebelum seretan jangan tergabung
  undoManager.captureTimeout = Infinity
  undoManager.on('stack-item-added', onAdded)
  if (typeof window !== 'undefined') { window.addEventListener('blur', onBlur); window.addEventListener('keydown', onKey, { capture: true }); UPS.forEach((t) => window.addEventListener(t, onUp)) }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis)
}

// cancel (Esc): urungkan langkah seretan lewat undo (bukan tulis balik + buang langkah: itu membuat undo sebelumnya
// tidak bisa memulihkan kunci yang sama), lalu buang entri redo-nya. false = tidak ada langkah seretan di puncak.
export function endDragUndo(cancel = false): boolean {
  if (prev === null) return false
  undoManager.captureTimeout = prev
  prev = null
  undoManager.stopCapturing()
  undoManager.off('stack-item-added', onAdded)
  if (typeof window !== 'undefined') { window.removeEventListener('blur', onBlur); window.removeEventListener('keydown', onKey, { capture: true }); UPS.forEach((t) => window.removeEventListener(t, onUp)) }
  if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis)
  const mine = added.length > 0 && undoManager.undoStack.at(-1) === added.at(-1)
  added = []
  if (!cancel || !mine) return false
  undoManager.undo()
  undoManager.redoStack.pop()
  useUndo.setState({ canUndo: undoManager.undoStack.length > 0, canRedo: undoManager.redoStack.length > 0 })
  return true
}

// Ketik jarak saat menyeret (meter): "3" = sepanjang arah seret, "3x-2" = timur/utara, "3a45" = panjang + sudut.
// Koma = pemisah, sama dengan ketik ukuran saat menggambar.
export function parseMove(s: string, dirDeg: number): { dx: number; dy: number } | null {
  const m = /^(-?\d*\.?\d+)(?:([xa])(-?\d*\.?\d+))?$/.exec(s.toLowerCase().replace(',', 'x'))
  if (!m) return null
  const a = parseFloat(m[1]), b = m[3] === undefined ? NaN : parseFloat(m[3])
  if (m[2] === 'x') return { dx: a, dy: b }
  const deg = m[2] === 'a' ? b : dirDeg, r = (deg * Math.PI) / 180
  return { dx: a * Math.cos(r), dy: a * Math.sin(r) }
}

// Ring dalam meter lokal di sekitar o (proyeksi linear, jadi persegi tetap persegi)
const toM = (pts: Pt[], o: Pt) => { const m = mPerDeg(o[1]); return pts.map((p): Pt => [(p[0] - o[0]) * m.x, (p[1] - o[1]) * m.y]) }
const area2 = (q: Pt[]) => q.reduce((s, p, i) => { const r = q[(i + 1) % q.length]; return s + p[0] * r[1] - r[0] * p[1] }, 0)

// Normal keluar (satuan, meter) sisi i → i+1
export function edgeNormal(pts: Pt[], i: number): Pt {
  const q = toM(pts, pts[i]), a = q[i], b = q[(i + 1) % q.length]
  const ex = b[0] - a[0], ey = b[1] - a[1], len = Math.hypot(ex, ey) || 1, s = area2(q) > 0 ? 1 : -1
  return [(s * ey) / len, (-s * ex) / len]
}

// Dorong sisi i sejauh offsetM (positif = keluar). Ujung sisi meluncur di sisi tetangganya, jadi semua arah sisi tetap
// (persegi tetap persegi). Tetangga hampir sejajar sisi: ujung digeser tegak lurus saja.
export function pushEdge(pts: Pt[], i: number, offsetM: number): Pt[] {
  const n = pts.length, j = (i + 1) % n, o = pts[i], m = mPerDeg(o[1])
  const q = toM(pts, o)
  const [nx, ny] = edgeNormal(pts, i)
  const slide = (k: number, nb: number): Pt => {
    const ax = q[k][0] - q[nb][0], ay = q[k][1] - q[nb][1], d = ax * nx + ay * ny
    if (Math.abs(d) < 0.1 * Math.hypot(ax, ay)) return [q[k][0] + nx * offsetM, q[k][1] + ny * offsetM]
    return [q[k][0] + (ax * offsetM) / d, q[k][1] + (ay * offsetM) / d]
  }
  const a = slide(i, (i - 1 + n) % n), b = slide(j, (j + 1) % n)
  const back = (p: Pt): Pt => [o[0] + p[0] / m.x, o[1] + p[1] / m.y]
  return pts.map((p, k) => (k === i ? back(a) : k === j ? back(b) : p))
}

// Jarak dorong (m) dari titik tengah sisi ke p, diproyeksikan ke normal sisi
export function pushOffset(pts: Pt[], i: number, p: Pt): number {
  const a = pts[i], b = pts[(i + 1) % pts.length], mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m = mPerDeg(mid[1])
  const [nx, ny] = edgeNormal(pts, i)
  return (p[0] - mid[0]) * m.x * nx + (p[1] - mid[1]) * m.y * ny
}

// Panduan jarak + snap jarak sama ke ruangan/perangkat di lantai ini. Garis sejajar (align) menang di sumbunya.
export function spaceSnap(b: Box | Pt, exclude: string[], zoom: number, align: Guide[]): { dx: number; dy: number; guides: Guide[] } {
  if (!useEditor.getState().snapOn || mods.alt) return { dx: 0, dy: 0, guides: [] }
  const box = Array.isArray(b) ? pointBox(b) : b
  const s = spacingGuides(box, alignTargets(exclude), snapTol(zoom), mPerDeg((box.minY + box.maxY) / 2))
  const vert = align.some((g) => g.kind === 'align' && g.line[0][0] === g.line[1][0])
  const horz = align.some((g) => g.kind === 'align' && g.line[0][1] === g.line[1][1])
  if (!vert && !horz) return s
  // sumbu yang sudah sejajar: hitung ulang panduan jarak tanpa menggeser sumbu itu
  const b2 = { minX: box.minX + (vert ? 0 : s.dx), maxX: box.maxX + (vert ? 0 : s.dx), minY: box.minY + (horz ? 0 : s.dy), maxY: box.maxY + (horz ? 0 : s.dy) }
  const t = spacingGuides(b2, alignTargets(exclude), 0, mPerDeg((box.minY + box.maxY) / 2))
  return { dx: vert ? 0 : s.dx, dy: horz ? 0 : s.dy, guides: t.guides }
}

// Label Δ untuk chip Hud: perpindahan total sejak awal seret (derajat → meter)
export const deltaLabel = (dx: number, dy: number, lat: number) => {
  const m = mPerDeg(lat)
  return `Δ ${unit(dx * m.x, 'm', 2)} · ${unit(dy * m.y, 'm', 2)}`
}
