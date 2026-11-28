import { bbox, linkPath, mPerDeg, open, type Pt } from './geo'
import { stairDir, stairInfo, stairLines } from './stairs'
import { linkMeta } from './links'
import type { Data } from './dataStore'
import { effStatus, type LiveState } from './live'
import { floorName } from './dataUtil'

// Laporan: Excel (inventaris perangkat + daftar kabel) dan PDF (denah per lantai + tabel). Library dimuat saat dibutuhkan.
const TYPE: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access Point', server: 'Server' }
const KIND: Record<string, string> = { utp: 'UTP', fiber: 'Fiber', wireless: 'Wireless' }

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
  const head = (h: string[]) => h.map((value) => ({ value, fontWeight: 'bold' as const, backgroundColor: '#dee2e6' }))
  const cell = (r: (string | number)[]) => r.map((v) => (v === '' ? null : { value: v }))
  const blob = await writeXlsxFile([
    { sheet: 'Perangkat', data: [head(DEVICE_HEAD), ...devices.map(cell)], stickyRowsCount: 1, columns: DEVICE_HEAD.map(() => ({ width: 18 })) },
    { sheet: 'Kabel', data: [head(CABLE_HEAD), ...cables.map(cell)], stickyRowsCount: 1, columns: CABLE_HEAD.map(() => ({ width: 18 })) },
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
  const head = 'Gedung,Perangkat,Uptime (%),RTT rata-rata (ms),Insiden,Down terlama (menit),Cakupan data (%),Catatan'
  download(new Blob(['\ufeff' + [head, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' }), `netmap-sla-${days}hari-${stamp()}.csv`)
}

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const DEV_COLOR: Record<string, string> = { router: '#d9480f', switch: '#1971c2', ap: '#2f9e44', server: '#7048e8' }

export async function exportPdf(d: Data, only?: { building: string }, live: Record<string, LiveState> = {}) {
  const { jsPDF } = await import('jspdf')
  const { default: autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const W = 297, H = 210, M = 12
  let first = true
  const buildings = d.buildings.filter((b) => !only || b.id === only.building)

  for (const b of buildings) {
    for (const fl of [...b.floors].sort((x, y) => x.level - y.level)) {
      if (!first) doc.addPage()
      first = false
      doc.setFontSize(14); doc.setTextColor(33)
      doc.text(`${b.name} — ${fl.name.trim()}`, M, M + 4)
      doc.setFontSize(8); doc.setTextColor(120)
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

      doc.setLineWidth(0.5); doc.setDrawColor(73, 80, 87); doc.setFillColor(255, 255, 255)
      poly(o, 'FD')
      const here = <T extends { properties: { building: string; level: number } }>(f: T) => f.properties.building === b.id && f.properties.level === fl.level
      const info = stairInfo(d.rooms.features)
      // Ruangan
      doc.setLineWidth(0.25)
      for (const f of d.rooms.features.filter(here)) {
        const p = f.properties, r = open(f.geometry.coordinates[0])
        const fill = p.color ?? (p.kind === 'corridor' ? '#f1f3f5' : p.kind === 'stair' ? (stairDir(info.get(p.id)) === 'down' ? '#d0bfff' : '#ffd8a8') : p.kind === 'void' ? '#ffffff' : '#a5d8ff')
        doc.setFillColor(...hex(fill)); doc.setDrawColor(...hex(p.kind === 'stair' ? '#d9480f' : '#1971c2'))
        poly(r, 'FD')
        const bb = bbox(r), cx = (X([bb.minX, 0]) + X([bb.maxX, 0])) / 2, cy = (Y([0, bb.minY]) + Y([0, bb.maxY])) / 2
        if (p.kind === 'void') { doc.setDrawColor(73, 80, 87); doc.line(X([bb.minX, 0]), Y([0, bb.maxY]), X([bb.maxX, 0]), Y([0, bb.minY])); doc.line(X([bb.minX, 0]), Y([0, bb.minY]), X([bb.maxX, 0]), Y([0, bb.maxY])) }
        else if (p.kind !== 'corridor' && p.name) { doc.setFontSize(6); doc.setTextColor(11, 74, 143); doc.text(p.name, cx, cy, { align: 'center', maxWidth: Math.abs(X([bb.maxX, 0]) - X([bb.minX, 0])) }) }
      }
      // Anak tangga + panah arah dari lantai ini (bagian bordes tanpa garis)
      doc.setLineWidth(0.15)
      for (const f of d.rooms.features.filter(here)) {
        const p = f.properties, it = info.get(p.id)
        if (p.kind !== 'stair') continue
        doc.setDrawColor(...hex(stairDir(it) === 'down' ? '#7048e8' : '#d9480f'))
        for (const line of stairLines(f, it)) line.slice(1).forEach((q, i) => doc.line(X(line[i]), Y(line[i]), X(q), Y(q)))
      }
      // Pintu
      doc.setDrawColor(141, 85, 36); doc.setLineWidth(0.7)
      for (const f of d.doors.features.filter(here)) { const [a, c] = f.geometry.coordinates as Pt[]; doc.line(X(a), Y(a), X(c), Y(c)) }
      // Kabel
      const dev = new Map(d.devices.features.map((f) => [f.properties.id, f]))
      for (const l of d.links) {
        const a = dev.get(l.a), c = dev.get(l.b)
        if (!a || !c || !here(a) || !here(c)) continue
        const path = linkPath(l, a.geometry.coordinates as Pt, c.geometry.coordinates as Pt)
        doc.setDrawColor(...hex(l.kind === 'fiber' ? '#f08c00' : l.kind === 'wireless' ? '#1c7ed6' : '#495057')); doc.setLineWidth(0.4)
        doc.setLineDashPattern(l.kind === 'wireless' ? [1.2, 1.2] : [], 0)
        path.slice(1).forEach((p, i) => doc.line(X(path[i]), Y(path[i]), X(p), Y(p)))
        doc.setLineDashPattern([], 0)
      }
      // Perangkat
      for (const f of d.devices.features.filter(here)) {
        const p = f.geometry.coordinates as Pt
        doc.setFillColor(...hex(DEV_COLOR[f.properties.type] ?? '#868e96')); doc.setDrawColor(255, 255, 255); doc.setLineWidth(0.3)
        doc.circle(X(p), Y(p), 1.4, 'FD')
        doc.setFontSize(6); doc.setTextColor(33); doc.text(f.properties.name, X(p), Y(p) + 3.6, { align: 'center' })
      }
      // Legenda
      let lx = M
      doc.setFontSize(7)
      for (const [t, c] of Object.entries(DEV_COLOR)) { doc.setFillColor(...hex(c)); doc.circle(lx + 1, H - M + 2, 1.2, 'F'); doc.setTextColor(60); doc.text(TYPE[t], lx + 3.5, H - M + 3); lx += 28 }
      doc.setTextColor(60); doc.text(`Skala ± 1 : ${Math.round(1000 / s)}`, W - M, H - M + 3, { align: 'right' })
    }
  }

  const { devices, cables } = rows(d, live)
  // Perangkat: gedungnya sendiri; kabel: dipertahankan bila salah satu ujung ada di gedung ini
  const keep = (r: { b: (string | undefined)[] }) => !only || r.b.includes(only.building)
  doc.addPage()
  doc.setFontSize(13); doc.setTextColor(33); doc.text('Inventaris perangkat', M, M + 4)
  autoTable(doc, { head: [DEVICE_HEAD], body: devices.filter(keep).map((x) => x.row.map(String)), startY: M + 8, styles: { fontSize: 7 }, headStyles: { fillColor: [54, 79, 199] }, margin: { left: M, right: M } })
  doc.addPage()
  doc.setFontSize(13); doc.text('Daftar kabel', M, M + 4)
  autoTable(doc, { head: [CABLE_HEAD], body: cables.filter(keep).map((x) => x.row.map(String)), startY: M + 8, styles: { fontSize: 7 }, headStyles: { fillColor: [54, 79, 199] }, margin: { left: M, right: M } })

  download(doc.output('blob'), `netmap-denah-${stamp()}.pdf`)
}

// Label QR perangkat (A4, 3 × 8 label 70 × 37 mm): QR berisi <origin>/d/<id> yang membuka peta di perangkat itu.
// Ditempel di perangkat/rak; teknisi memindai di lapangan untuk melihat posisi, port, dan status.
export async function exportLabels(d: Data, origin: string, only?: { building: string }) {
  const [{ jsPDF }, { encode }] = await Promise.all([import('jspdf'), import('uqr')])
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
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
    doc.setTextColor(20); doc.setFontSize(10); doc.setFont('helvetica', 'bold')
    doc.text(doc.splitTextToSize(p.name, tw).slice(0, 2), tx, qy + 4)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(70)
    doc.text([TYPE[p.type] ?? p.type, p.ip || '–', ...doc.splitTextToSize(`${bName(p.building)} · ${fName(p.building, p.level)}${p.room ? ` · ${p.room}` : ''}`, tw).slice(0, 2)], tx, qy + 13)
  })
  if (!devs.length) doc.text('Belum ada perangkat.', 10, 10)
  doc.save(`label-perangkat${only ? `-${bName(only.building)}` : ''}.pdf`)
}
