import { create } from 'zustand'
import { bbox, mPerDeg, type Pt } from './geo'
import type { FloorPlan } from './types'

// Denah latar: gambar denah (hasil scan/ekspor CAD) dipasang di bawah gambar ruangan untuk dijiplak.
// Posisi = titik tengah + lebar (m) + putaran; tinggi mengikuti rasio gambar.

// Mode "geser denah": seret di peta memindahkan gambar, bukan memilih/menggeser objek
export const usePlan = create<{ adjust: boolean; setAdjust: (adjust: boolean) => void }>((set) => ({ adjust: false, setAdjust: (adjust) => set({ adjust }) }))

export const planUrl = (p: FloorPlan) => `${import.meta.env.BASE_URL}api/plans/${p.file}`

// Empat sudut untuk sumber gambar MapLibre: kiri-atas, kanan-atas, kanan-bawah, kiri-bawah. rot = derajat searah jarum jam.
export function planCorners(p: FloorPlan): [Pt, Pt, Pt, Pt] {
  if (p.corners) return p.corners
  const m = mPerDeg(p.center[1]), hw = p.width / 2, hh = (p.width * p.ratio) / 2, r = (p.rot * Math.PI) / 180
  const at = (x: number, y: number): Pt => [p.center[0] + (x * Math.cos(r) + y * Math.sin(r)) / m.x, p.center[1] + (-x * Math.sin(r) + y * Math.cos(r)) / m.y]
  return [at(-hw, hh), at(hw, hh), at(hw, -hh), at(-hw, -hh)]
}

// Pas ke denah gedung: di tengah, sebesar mungkin tanpa keluar dari kotak gedung, tanpa putaran
export function fitPlan(outline: Pt[], ratio: number): Pick<FloorPlan, 'center' | 'width' | 'rot'> {
  const b = bbox(outline), m = mPerDeg((b.minY + b.maxY) / 2)
  const wM = (b.maxX - b.minX) * m.x, hM = (b.maxY - b.minY) * m.y
  return { center: [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2], width: Math.min(wM, hM / ratio), rot: 0 }
}

const MAX_PX = 4096 // batas tekstur yang aman di kebanyakan GPU

const decode = (file: File) => createImageBitmap(file).catch(() => { throw new Error('File bukan gambar yang bisa dibaca (pakai PNG, JPG, atau WebP)') })

// Rasio tinggi/lebar dari berkas lokal: dibaca sebelum unggah supaya pratinjau bisa dipasang seketika
export async function imageRatio(file: File): Promise<number> {
  const img = await decode(file)
  const r = img.height / img.width
  img.close()
  return r
}

// Pratinjau unggahan: gambar lokal (object URL) tampil di peta sampai upload selesai; error = alasan gagal, tampil inline di panel
export const usePlanUpload = create<{ bid?: string; level?: number; url?: string; plan?: FloorPlan; error?: string }>(() => ({}))

export function showPlanUpload(bid: string, level: number, url: string, plan: FloorPlan) {
  const prev = usePlanUpload.getState().url
  if (prev) URL.revokeObjectURL(prev) // pratinjau lama digantikan, URL-nya dilepas
  usePlanUpload.setState({ bid, level, url, plan, error: undefined })
}

// Lepas pratinjau: url harus cocok supaya pengunggahan yang sudah digantikan tidak menghapus pratinjau baru; tanpa url = bersihkan semua
export function dropPlanUpload(url?: string) {
  const s = usePlanUpload.getState()
  if (url && s.url !== url) return
  if (s.url) URL.revokeObjectURL(s.url)
  usePlanUpload.setState({ bid: undefined, level: undefined, url: undefined, plan: undefined })
}

// Unggah gambar: diperkecil bila perlu lalu dikodekan ulang (PNG; JPEG bila PNG terlalu besar)
export async function uploadPlan(file: File): Promise<{ file: string; ratio: number }> {
  const img = await decode(file)
  const k = Math.min(1, MAX_PX / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) // latar transparan jadi putih
  g.drawImage(img, 0, 0, c.width, c.height)
  img.close()
  const blob = (q: string, quality?: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Gagal mengubah gambar'))), q, quality))
  let b = await blob('image/png')
  if (b.size > 8 * 1024 * 1024) b = await blob('image/jpeg', 0.85)
  const res = await fetch(`${import.meta.env.BASE_URL}api/plans`, { method: 'POST', body: b, headers: { 'content-type': b.type } })
  if (!res.ok) throw new Error(`Unggah gagal (${res.status})`)
  const { id } = (await res.json()) as { id: string }
  return { file: id, ratio: c.height / c.width }
}

// Pin sudut: seret satu sudut. center/width/rot disegarkan dari sudut baru supaya kolom angka di panel tetap mendekati gambar.
export function dragCorner(p: FloorPlan, i: number, to: Pt): FloorPlan {
  const c = planCorners(p).map((q, j) => (j === i ? to : q)) as [Pt, Pt, Pt, Pt]
  const m = mPerDeg(p.center[1])
  const [a, b] = c
  const dx = (b[0] - a[0]) * m.x, dy = (b[1] - a[1]) * m.y
  return { ...p, corners: c, center: [(c[0][0] + c[2][0]) / 2, (c[0][1] + c[2][1]) / 2], width: Math.hypot(dx, dy) || p.width, rot: -(Math.atan2(dy, dx) * 180) / Math.PI }
}

// Geser seluruh gambar (mode "geser denah"); sudut pin ikut
export function shiftPlan(p: FloorPlan, dx: number, dy: number): FloorPlan {
  return { ...p, center: [p.center[0] + dx, p.center[1] + dy], ...(p.corners ? { corners: p.corners.map((q) => [q[0] + dx, q[1] + dy]) as FloorPlan['corners'] } : {}) }
}

// Ubah posisi lewat angka (lebar/putar/pas ke gedung): pin sudut dilepas, gambar kembali ke bentuk persegi panjang
export const unpin = (p: FloorPlan, patch: Partial<FloorPlan> = {}): FloorPlan => { const { corners: _c, ...rest } = p; return { ...rest, ...patch } }
