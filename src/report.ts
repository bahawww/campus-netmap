import { bbox, linkPath, mPerDeg, open, type Pt } from './geo'
import { stairInfo } from './stairs'
import { stairPlan2d } from './stairPlan2d'
import { linkMeta } from './links'
import { cableBom } from './poe'
import type { Data } from './dataStore'
import { effStatus, type LiveState } from './live'
import { floorName } from './dataUtil'
import { LINK_KIND_LABEL } from './labels'
import { MAP, resolveStoredColor } from './mapPalette'

// Laporan: Excel (inventaris perangkat + daftar kabel) dan PDF (denah per lantai + tabel). Library dimuat saat dibutuhkan.
const TYPE: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server' }
const KIND: Record<string, string> = LINK_KIND_LABEL

// Tiap baris membawa id gedung sumbernya (b) supaya filter per gedung tidak bergantung pada teks tabel.
function rows(d: Data, live: Record<string, LiveState> = {}) {
  const bName = (id: string) => d.buildings.find((b) => b.id === id)?.name ?? id
  const fName = (id: string, lv: number) => floorName(d.buildings.find((b) => b.id === id), lv)
  const dev = new Map(d.devices.features.map((f) => [f.properties.id, f]))
  const ST: Record<string, string> = { up: 'UP', down: 'DOWN', none: 'Tidak dipantau' }
  const devices = d.devices.features.map((f) => {
    const p = f.properties
    const row = [p.name, TYPE[p.type] ?? p.type, bName(p.building), fName(p.building, p.level), p.room || '', p.ip || '', p.mac || '', p.model || '', p.ports ?? '', ST[effStatus(p, live)], p.notes || '']
    return { row, b: [p.building] }
  })
  const cables = d.links.map((l) => {
    const a = dev.get(l.a), b = dev.get(l.b)
    const len = a && b ? linkMeta(l, a, b).meters : 0
    const row = [l.label || l.id, KIND[l.kind] ?? l.kind, a?.properties.name ?? l.a, l.portA || '', b?.properties.name ?? l.b, l.portB || '', Number(len.toFixed(1)), a ? `${bName(a.properties.building)} / ${fName(a.properties.building, a.properties.level)}` : '', b ? `${bName(b.properties.building)} / ${fName(b.properties.building, b.properties.level)}` : '']
    return { row, b: [a?.properties.building, b?.properties.building] }
  })
  return { devices, cables }
}
export const DEVICE_HEAD = ['Nama', 'Jenis', 'Gedung', 'Lantai', 'Ruang', 'IP', 'MAC', 'Model', 'Port', 'Status', 'Catatan']
export const CABLE_HEAD = ['Label', 'Jenis', 'Dari', 'Port', 'Ke', 'Port', 'Panjang (m)', 'Lokasi A', 'Lokasi B']
export const BOM_HEAD = ['Jenis', 'Jumlah', 'Total Panjang (m)']

/** Baris ringkasan BOM kabel per jenis (UTP, Fiber, Nirkabel, Total Kabel Fisik). */
export function bomRows(d: Data, only?: { building: string }): (string | number)[][] {
  const dev = new Map(d.devices.features.map((f) => [f.properties.id, f]))
  const links = only ? d.links.filter((l) => dev.get(l.a)?.properties.building === only.building || dev.get(l.b)?.properties.building === only.building) : d.links
  const bom = cableBom(links, d.devices.features)
  return [
    ['UTP', bom.utp.count, Number(bom.utp.meters.toFixed(1))],
    ['Fiber', bom.fiber.count, Number(bom.fiber.meters.toFixed(1))],
    [LINK_KIND_LABEL.wireless, bom.wireless.count, Number(bom.wireless.meters.toFixed(1))],
    ['Total Kabel Fisik (UTP + Fiber)', bom.utp.count + bom.fiber.count, Number(bom.wiredMeters.toFixed(1))],
  ]
}

const download = (blob: Blob, name: string) => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
const stamp = () => new Date().toISOString().slice(0, 10)

export async function exportXlsx(d: Data, live: Record<string, LiveState> = {}) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const { devices: dv, cables: cb } = rows(d, live)
  const devices = dv.map((x) => x.row), cables = cb.map((x) => x.row)
  const head = (h: string[]) => h.map((value) => ({ value, fontWeight: 'bold' as const, backgroundColor: MAP.light.surface.surface2 }))
  const cell = (r: (string | number)[]) => r.map((v) => (v === '' ? null : { value: v }))
  const blob = await writeXlsxFile([
    { sheet: 'Perangkat', data: [head(DEVICE_HEAD), ...devices.map(cell)], stickyRowsCount: 1, columns: DEVICE_HEAD.map(() => ({ width: 18 })) },
    { sheet: 'Kabel', data: [head(CABLE_HEAD), ...cables.map(cell)], stickyRowsCount: 1, columns: CABLE_HEAD.map(() => ({ width: 18 })) },
    { sheet: 'BOM Kabel', data: [head(BOM_HEAD), ...bomRows(d).map(cell)], stickyRowsCount: 1, columns: BOM_HEAD.map(() => ({ width: 26 })) },
  ] as never).toBlob()
  download(blob, `netmap-inventaris-${stamp()}.xlsx`)
}

// CSV kejadian status (daftar di memori server/klien). Sel berawalan = + - @ dinetralkan agar tidak dibaca sebagai rumus oleh Excel.
export const csvCell = (v: string | number) => { let t = String(v); if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t }
export function exportEventsCsv(events: { t: number; id: string; name: string; status: string }[]) {
  const body = events.map((e) => [new Date(e.t).toISOString(), e.name, e.id, e.status.toUpperCase()].map(csvCell).join(','))
  download(new Blob(['\ufeff' + ['Waktu,Perangkat,ID,Status', ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' }), `netmap-kejadian-${stamp()}.csv`)
}

// CSV laporan SLA (/laporan): satu baris per gedung lalu baris perangkatnya. Kolom Perangkat kosong = baris total gedung.
type SlaCsvRow = { name: string; building: string; uptime: number | null; rtt: number | null; incidents: number; longestDown: number; coverage: number; devices?: SlaCsvRow[] }
export function exportSlaCsv(rows: SlaCsvRow[], days: number, target: number) {
  const fix = (v: number | null, d: number) => (v === null ? '' : v.toFixed(d))
  const line = (r: SlaCsvRow, dev: boolean) => [r.building, dev ? r.name : '', fix(r.uptime, 3), fix(r.rtt, 1), r.incidents, Math.round(r.longestDown / 60_000), r.coverage.toFixed(1), r.uptime !== null && r.uptime < target ? 'Di bawah target' : ''].map(csvCell).join(',')
  const body = rows.flatMap((b) => [line(b, false), ...(b.devices ?? []).map((d) => line(d, true))])
  const head = 'Gedung,Perangkat,Uptime (%),RTT rata-rata (ms),Insiden,Mati terlama (menit),Cakupan data (%),Catatan'
  download(new Blob(['\ufeff' + [head, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' }), `netmap-sla-${days}hari-${stamp()}.csv`)
}

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const PDF_PAL = MAP.light
const DEV_TYPES = ['router', 'switch', 'ap', 'server'] as const

function drawPdfShape(doc: { circle: (x: number, y: number, r: number, s: string) => void; rect: (x: number, y: number, w: number, h: number, s: string) => void; triangle: (x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, s: string) => void; lines: (l: [number, number][], x: number, y: number, s: [number, number], st: string, c: boolean) => void }, type: string, x: number, y: number, r: number) {
  if (type === 'router') doc.circle(x, y, r, 'FD')
  else if (type === 'switch') doc.rect(x - r, y - r, r * 2, r * 2, 'FD')
  else if (type === 'ap') doc.triangle(x, y - r * 1.1, x + r * 1.1, y + r * 0.9, x - r * 1.1, y + r * 0.9, 'FD')
  else if (type === 'server') doc.rect(x - r * 0.7, y - r * 1.15, r * 1.4, r * 2.3, 'FD')
  else doc.lines([[r, r], [-r, r], [-r, -r]], x, y - r, [1, 1], 'FD', true)
}

// Plus Jakarta Sans di PDF: TTF statis di public/fonts (di-instance dari font variabel fontsource).
// Gagal dimuat (offline/404): PDF tetap jadi dengan Helvetica.
type Pdf = InstanceType<typeof import('jspdf').jsPDF>
async function embedFont(doc: Pdf): Promise<string> {
  try {
    for (const [style, file] of [['normal', 'Regular'], ['bold', 'Bold']] as const) {
      const res = await fetch(`/fonts/PlusJakartaSans-${file}.ttf`)
      if (!res.ok) throw new Error(`font ${res.status}`)
      const buf = new Uint8Array(await res.arrayBuffer())
      let bin = ''
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
      doc.addFileToVFS(`PlusJakartaSans-${file}.ttf`, btoa(bin))
      doc.addFont(`PlusJakartaSans-${file}.ttf`, 'PlusJakartaSans', style)
    }
    doc.setFont('PlusJakartaSans', 'normal')
    return 'PlusJakartaSans'
  } catch {
    return 'helvetica'
  }
}

export async function exportPdf(d: Data, only?: { building: string }, live: Record<string, LiveState> = {}) {
  const { jsPDF } = await import('jspdf')
  const { default: autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const font = await embedFont(doc)
  const W = 297, H = 210, M = 12
  let first = true
  const buildings = d.buildings.filter((b) => !only || b.id === only.building)

  for (const b of buildings) {
    for (const fl of [...b.floors].sort((x, y) => x.level - y.level)) {
      if (!first) doc.addPage()
      first = false
      doc.setFontSize(14); doc.setTextColor(...hex(PDF_PAL.surface.fg))
      doc.text(`${b.name} — ${fl.name.trim()}`, M, M + 4)
      doc.setFontSize(8); doc.setTextColor(...hex(PDF_PAL.surface.muted))
      doc.text(`Peta jaringan kampus · ${new Date().toLocaleDateString('id-ID')}`, W - M, M + 4, { align: 'right' })

      const o = b.outline as Pt[], box = bbox(o), mp = mPerDeg((box.minY + box.maxY) / 2)
      const wM = (box.maxX - box.minX) * mp.x, hM = (box.maxY - box.minY) * mp.y
      const areaW = W - 2 * M, areaH = H - 2 * M - 16
      const s = Math.min(areaW / wM, areaH / hM) // mm per meter
      const ox = M + (areaW - wM * s) / 2, oy = M + 10 + (areaH - hM * s) / 2
      const X = (p: Pt) => ox + (p[0] - box.minX) * mp.x * s
      const Y = (p: Pt) => oy + (box.maxY - p[1]) * mp.y * s
      const poly = (pts: Pt[], style: 'S' | 'F' | 'FD') => {
        const xy = pts.map((p) => [X(p), Y(p)] as const)
        doc.lines(xy.slice(1).map((p, i) => [p[0] - xy[i][0], p[1] - xy[i][1]] as [number, number]), xy[0][0], xy[0][1], [1, 1], style, true)
      }

      doc.setLineWidth(0.5); doc.setDrawColor(...hex(PDF_PAL.bld.outline)); doc.setFillColor(...hex(PDF_PAL.floor.fill))
      poly(o, 'FD')
      const here = <T extends { properties: { building: string; level: number } }>(f: T) => f.properties.building === b.id && f.properties.level === fl.level
      const info = stairInfo(d.rooms.features)
      // Ruangan
      doc.setLineWidth(0.25)
      for (const f of d.rooms.features.filter(here)) {
        const p = f.properties, r = open(f.geometry.coordinates[0])
        const fill = resolveStoredColor(p.color) ?? (p.kind === 'corridor' ? PDF_PAL.room.corridorFill : p.kind === 'stair' ? PDF_PAL.room.stairFill : p.kind === 'void' ? PDF_PAL.surface.bg : PDF_PAL.room.roomFill)
        const stroke = p.kind === 'corridor' ? PDF_PAL.room.corridorLine : p.kind === 'stair' ? PDF_PAL.room.stairLine : PDF_PAL.room.roomLine
        doc.setFillColor(...hex(fill)); doc.setDrawColor(...hex(stroke))
        poly(r, 'FD')
        const bb = bbox(r), cx = (X([bb.minX, 0]) + X([bb.maxX, 0])) / 2, cy = (Y([0, bb.minY]) + Y([0, bb.maxY])) / 2
        if (p.kind === 'void') { doc.setDrawColor(...hex(PDF_PAL.room.voidHatch)); doc.line(X([bb.minX, 0]), Y([0, bb.maxY]), X([bb.maxX, 0]), Y([0, bb.minY])); doc.line(X([bb.minX, 0]), Y([0, bb.minY]), X([bb.maxX, 0]), Y([0, bb.maxY])) }
        else if (p.kind !== 'corridor' && p.name) { doc.setFontSize(6); doc.setTextColor(...hex(PDF_PAL.room.text)); doc.text(p.name, cx, cy, { align: 'center', maxWidth: Math.abs(X([bb.maxX, 0]) - X([bb.minX, 0])) }) }
      }
      // Simbol denah tangga (src/stairPlan2d.ts): injakan, garis potong, garis jalan + panah, bagian di atas bidang potong putus-putus, teks NAIK/TURUN
      for (const f of d.rooms.features.filter(here)) {
        const p = f.properties, it = info.get(p.id)
        if (p.kind !== 'stair') continue
        const plan = stairPlan2d(f, it)
        doc.setDrawColor(...hex(PDF_PAL.room.stairLine))
        for (const l of plan.lines) {
          doc.setLineWidth(l.role === 'walk' || l.role === 'head' ? 0.22 : 0.15)
          doc.setLineDashPattern(l.role === 'hidden' ? [0.6, 0.4] : [], 0)
          l.coords.slice(1).forEach((q, i) => doc.line(X(l.coords[i]), Y(l.coords[i]), X(q), Y(q)))
        }
        doc.setLineDashPattern([], 0)
        doc.setFontSize(Math.min(5, Math.max(2.5, 0.28 * s * 2.835))); doc.setTextColor(...hex(PDF_PAL.room.stairLine)) // ±28 cm di kertas (1 mm = 2,835 pt)
        for (const t of plan.labels) doc.text(t.text, X(t.pt), Y(t.pt), { align: 'center', baseline: 'middle', angle: -t.angleDeg })
      }
      doc.setLineWidth(0.15)
      // Pintu
      doc.setDrawColor(...hex(PDF_PAL.room.door)); doc.setLineWidth(0.7)
      for (const f of d.doors.features.filter(here)) { const [a, c] = f.geometry.coordinates as Pt[]; doc.line(X(a), Y(a), X(c), Y(c)) }
      // Kabel
      const dev = new Map(d.devices.features.map((f) => [f.properties.id, f]))
      for (const l of d.links) {
        const a = dev.get(l.a), c = dev.get(l.b)
        if (!a || !c || !here(a) || !here(c)) continue
        const path = linkPath(l, a.geometry.coordinates as Pt, c.geometry.coordinates as Pt)
        doc.setDrawColor(...hex(l.kind === 'fiber' ? PDF_PAL.link.fiber : l.kind === 'wireless' ? PDF_PAL.link.wireless : PDF_PAL.link.utp))
        doc.setLineWidth(l.kind === 'fiber' ? 0.6 : 0.4)
        doc.setLineDashPattern(l.kind === 'wireless' ? [1.2, 1.2] : [], 0)
        path.slice(1).forEach((p, i) => doc.line(X(path[i]), Y(path[i]), X(p), Y(p)))
        doc.setLineDashPattern([], 0)
      }
      // Perangkat (bentuk sesuai jenis, satu warna grafit)
      for (const f of d.devices.features.filter(here)) {
        const p = f.geometry.coordinates as Pt
        doc.setFillColor(...hex(PDF_PAL.sig.normal)); doc.setDrawColor(...hex(PDF_PAL.room.halo)); doc.setLineWidth(0.3)
        drawPdfShape(doc, f.properties.type, X(p), Y(p), 1.4)
        doc.setFontSize(6); doc.setTextColor(...hex(PDF_PAL.surface.fg)); doc.text(f.properties.name, X(p), Y(p) + 3.6, { align: 'center' })
      }
      // Legenda
      let lx = M
      doc.setFontSize(7)
      for (const t of DEV_TYPES) { doc.setFillColor(...hex(PDF_PAL.sig.normal)); doc.setDrawColor(...hex(PDF_PAL.room.halo)); doc.setLineWidth(0.2); drawPdfShape(doc, t, lx + 1.2, H - M + 2, 1.1); doc.setTextColor(...hex(PDF_PAL.surface.muted)); doc.text(TYPE[t], lx + 3.8, H - M + 3); lx += 28 }
      doc.setTextColor(...hex(PDF_PAL.surface.muted)); doc.text(`Skala ± 1 : ${Math.round(1000 / s)}`, W - M, H - M + 3, { align: 'right' })
    }
  }

  const { devices, cables } = rows(d, live)
  // Perangkat: gedungnya sendiri; kabel: dipertahankan bila salah satu ujung ada di gedung ini
  const keep = (r: { b: (string | undefined)[] }) => !only || r.b.includes(only.building)
  doc.addPage()
  doc.setFontSize(13); doc.setTextColor(...hex(PDF_PAL.surface.fg)); doc.text('Inventaris perangkat', M, M + 4)
  autoTable(doc, { head: [DEVICE_HEAD], body: devices.filter(keep).map((x) => x.row.map(String)), startY: M + 8, styles: { font, fontSize: 7 }, headStyles: { fillColor: hex(PDF_PAL.surface.accentFill) }, margin: { left: M, right: M } })
  doc.addPage()
  doc.setFontSize(13); doc.setTextColor(...hex(PDF_PAL.surface.fg)); doc.text('Daftar kabel', M, M + 4)
  const bom = bomRows(d, only)
  doc.setFontSize(8); doc.setTextColor(...hex(PDF_PAL.surface.muted))
  doc.text(`BOM: UTP ${bom[0][1]} (${bom[0][2]} m) · Fiber ${bom[1][1]} (${bom[1][2]} m) · Nirkabel ${bom[2][1]} · Total fisik ${bom[3][2]} m`, M, M + 9)
  autoTable(doc, { head: [CABLE_HEAD], body: cables.filter(keep).map((x) => x.row.map(String)), startY: M + 13, styles: { font, fontSize: 7 }, headStyles: { fillColor: hex(PDF_PAL.surface.accentFill) }, margin: { left: M, right: M } })

  download(doc.output('blob'), `netmap-denah-${stamp()}.pdf`)
}

// Label QR perangkat (A4, 3 × 8 label 70 × 37 mm): QR berisi <origin>/d/<id> yang membuka peta di perangkat itu.
// Ditempel di perangkat/rak; teknisi memindai di lapangan untuk melihat posisi, port, dan status.
export async function exportLabels(d: Data, origin: string, only?: { building: string }) {
  const [{ jsPDF }, { encode }] = await Promise.all([import('jspdf'), import('uqr')])
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const font = await embedFont(doc)
  const COLS = 3, ROWS = 8, LW = 70, LH = 37.125, Q = 28
  const bName = (id: string) => d.buildings.find((b) => b.id === id)?.name ?? id
  const fName = (id: string, lv: number) => floorName(d.buildings.find((b) => b.id === id), lv)
  const devs = d.devices.features.map((f) => f.properties).filter((p) => !only || p.building === only.building)
    .sort((a, b) => bName(a.building).localeCompare(bName(b.building)) || a.level - b.level || a.name.localeCompare(b.name))
  devs.forEach((p, i) => {
    const k = i % (COLS * ROWS)
    if (i && !k) doc.addPage()
    const x = (k % COLS) * LW, y = Math.floor(k / COLS) * LH
    const qr = encode(`${origin}/d/${encodeURIComponent(p.id)}`, { ecc: 'M', border: 0 })
    const s = Q / qr.size, qx = x + 4, qy = y + (LH - Q) / 2
    doc.setFillColor(0, 0, 0)
    qr.data.forEach((row, r) => row.forEach((on, c) => { if (on) doc.rect(qx + c * s, qy + r * s, s + 0.01, s + 0.01, 'F') }))
    const tx = qx + Q + 3, tw = LW - (tx - x) - 3
    doc.setTextColor(20); doc.setFontSize(10); doc.setFont(font, 'bold')
    doc.text(doc.splitTextToSize(p.name, tw).slice(0, 2), tx, qy + 4)
    doc.setFont(font, 'normal'); doc.setFontSize(7.5); doc.setTextColor(70)
    doc.text([TYPE[p.type] ?? p.type, p.ip || '–', ...doc.splitTextToSize(`${bName(p.building)} · ${fName(p.building, p.level)}${p.room ? ` · ${p.room}` : ''}`, tw).slice(0, 2)], tx, qy + 13)
  })
  if (!devs.length) doc.text('Belum ada perangkat.', 10, 10)
  doc.save(`label-perangkat${only ? `-${bName(only.building)}` : ''}.pdf`)
}
