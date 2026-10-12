import { bbox, linkPath, mPerDeg, open, stairSteps, type Pt } from './geo'
import { stairSpec } from './stairs'
import { linkMeta } from './links'
import type { Data } from './dataStore'

// Laporan: Excel (inventaris perangkat + daftar kabel) dan PDF (denah per lantai + tabel). Library dimuat saat dibutuhkan.
const TYPE: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access Point', server: 'Server' }
const KIND: Record<string, string> = { utp: 'UTP', fiber: 'Fiber', wireless: 'Wireless' }

function rows(d: Data) {
  const bName = (id: string) => d.buildings.find((b) => b.id === id)?.name ?? id
  const fName = (id: string, lv: number) => d.buildings.find((b) => b.id === id)?.floors.find((f) => f.level === lv)?.name?.trim() ?? String(lv + 1)
  const dev = new Map(d.devices.features.map((f) => [f.properties.id, f]))
  const devices = d.devices.features.map((f) => {
    const p = f.properties
    return [p.name, TYPE[p.type] ?? p.type, bName(p.building), fName(p.building, p.level), p.room || '', p.ip || '', p.mac || '', p.model || '', p.ports ?? '', p.status === 'down' ? 'DOWN' : 'UP', p.notes || '']
  })
  const cables = d.links.map((l) => {
    const a = dev.get(l.a), b = dev.get(l.b)
    const len = a && b ? linkMeta(l, a, b).meters : 0
    return [l.label || l.id, KIND[l.kind] ?? l.kind, a?.properties.name ?? l.a, l.portA || '', b?.properties.name ?? l.b, l.portB || '', Number(len.toFixed(1)), a ? `${bName(a.properties.building)} / ${fName(a.properties.building, a.properties.level)}` : '', b ? `${bName(b.properties.building)} / ${fName(b.properties.building, b.properties.level)}` : '']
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

export async function exportXlsx(d: Data) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const { devices, cables } = rows(d)
  const head = (h: string[]) => h.map((value) => ({ value, fontWeight: 'bold' as const, backgroundColor: '#dee2e6' }))
  const cell = (r: (string | number)[]) => r.map((v) => (v === '' ? null : { value: v }))
  const blob = await writeXlsxFile([
    { sheet: 'Perangkat', data: [head(DEVICE_HEAD), ...devices.map(cell)], stickyRowsCount: 1, columns: DEVICE_HEAD.map(() => ({ width: 18 })) },
    { sheet: 'Kabel', data: [head(CABLE_HEAD), ...cables.map(cell)], stickyRowsCount: 1, columns: CABLE_HEAD.map(() => ({ width: 18 })) },
  ] as never).toBlob()
  download(blob, `netmap-inventaris-${stamp()}.xlsx`)
}

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const DEV_COLOR: Record<string, string> = { router: '#d9480f', switch: '#1971c2', ap: '#2f9e44', server: '#7048e8' }

export async function exportPdf(d: Data, only?: { building: string }) {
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
      // Ruangan
      doc.setLineWidth(0.25)
      for (const f of d.rooms.features.filter(here)) {
        const p = f.properties, r = open(f.geometry.coordinates[0])
        const fill = p.color ?? (p.kind === 'corridor' ? '#f1f3f5' : p.kind === 'stair' ? (p.flat ? '#ffe8cc' : (p.toLevel ?? p.level) < p.level ? '#d0bfff' : '#ffd8a8') : p.kind === 'void' ? '#ffffff' : '#a5d8ff')
        doc.setFillColor(...hex(fill)); doc.setDrawColor(...hex(p.kind === 'stair' ? '#d9480f' : '#1971c2'))
        poly(r, 'FD')
        const bb = bbox(r), cx = (X([bb.minX, 0]) + X([bb.maxX, 0])) / 2, cy = (Y([0, bb.minY]) + Y([0, bb.maxY])) / 2
        if (p.kind === 'void') { doc.setDrawColor(73, 80, 87); doc.line(X([bb.minX, 0]), Y([0, bb.maxY]), X([bb.maxX, 0]), Y([0, bb.minY])); doc.line(X([bb.minX, 0]), Y([0, bb.minY]), X([bb.maxX, 0]), Y([0, bb.maxY])) }
        else if (p.kind !== 'corridor' && p.name) { doc.setFontSize(6); doc.setTextColor(11, 74, 143); doc.text(p.name, cx, cy, { align: 'center', maxWidth: Math.abs(X([bb.maxX, 0]) - X([bb.minX, 0])) }) }
      }
      // Anak tangga + panah arah (bordes tanpa garis; bayangan tangga dari lantai lain yang belum berpasangan ikut digambar)
      const ids = new Set(d.rooms.features.map((f) => f.properties.id))
      const stairsHere = d.rooms.features.flatMap((f) => {
        const p = f.properties
        if (p.kind !== 'stair' || p.building !== b.id) return []
        if (p.level === fl.level) return [{ f, dir: p.toLevel === undefined ? 'none' as const : p.toLevel > p.level ? 'up' as const : 'down' as const, ghost: false }]
        return p.toLevel === fl.level && !p.flat && !p.links?.some((x) => ids.has(x)) ? [{ f, dir: p.level > fl.level ? 'up' as const : 'down' as const, ghost: true }] : []
      })
      doc.setLineWidth(0.15)
      for (const { f, dir, ghost } of stairsHere) {
        const p = f.properties
        const r = open(f.geometry.coordinates[0])
        if (ghost) { doc.setFillColor(...hex(dir === 'down' ? '#d0bfff' : '#ffd8a8')); doc.setDrawColor(...hex('#d9480f')); doc.setLineDashPattern([1, 1], 0); poly(r, 'FD'); doc.setLineDashPattern([], 0) }
        doc.setDrawColor(...hex(dir === 'down' ? '#7048e8' : '#d9480f'))
        const sp = stairSpec(d.rooms.features, { ...p, ...(ghost ? { ghostOf: p.level } : {}) }, f.geometry.coordinates[0])
        for (const line of stairSteps(r, { ...p, dir, n: sp && !p.ramp ? sp.risers - 1 : undefined })) line.slice(1).forEach((q, i) => doc.line(X(line[i]), Y(line[i]), X(q), Y(q)))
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

  const { devices, cables } = rows(d)
  const keep = (r: (string | number)[]) => !only || String(r[2]) === d.buildings.find((x) => x.id === only.building)?.name || String(r[7]).startsWith(d.buildings.find((x) => x.id === only.building)?.name ?? '\0')
  doc.addPage()
  doc.setFontSize(13); doc.setTextColor(33); doc.text('Inventaris perangkat', M, M + 4)
  autoTable(doc, { head: [DEVICE_HEAD], body: devices.filter(keep).map((r) => r.map(String)), startY: M + 8, styles: { fontSize: 7 }, headStyles: { fillColor: [54, 79, 199] }, margin: { left: M, right: M } })
  doc.addPage()
  doc.setFontSize(13); doc.text('Daftar kabel', M, M + 4)
  autoTable(doc, { head: [CABLE_HEAD], body: cables.filter(keep).map((r) => r.map(String)), startY: M + 8, styles: { fontSize: 7 }, headStyles: { fillColor: [54, 79, 199] }, margin: { left: M, right: M } })

  download(doc.output('blob'), `netmap-denah-${stamp()}.pdf`)
}
