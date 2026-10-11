// Membuat data contoh (dummy) untuk 1 gedung, 3 lantai.
// Koordinat hanya placeholder; ganti dengan denah kampus asli.
import { writeFileSync } from 'node:fs'

const [LNG0, LAT0] = [110.4338, -7.0530] // pojok gedung (dummy) di kampus Polines, Tembalang, Semarang
const W = 0.0002, H = 0.00015 // ukuran 1 ruangan dalam derajat
const floors = [
  { level: 0, name: 'Lantai 1' },
  { level: 1, name: 'Lantai 2' },
  { level: 2, name: 'Lantai 3' },
]

const box = (x, y, w = W, h = H) => {
  const [a, b] = [LNG0 + x * W, LAT0 + y * H]
  return [[[a, b], [a + w, b], [a + w, b + h], [a, b + h], [a, b]]]
}

const rooms = []
const devices = []
for (const f of floors) {
  rooms.push({ type: 'Feature', properties: { level: f.level, kind: 'corridor', name: 'Koridor' }, geometry: { type: 'Polygon', coordinates: box(0, 1, 5 * W, H) } })
  for (let i = 0; i < 5; i++) {
    for (const y of [0, 2]) {
      const name = `R${f.level + 1}.${y === 0 ? 'A' : 'B'}${i + 1}`
      rooms.push({ type: 'Feature', properties: { level: f.level, kind: 'room', name }, geometry: { type: 'Polygon', coordinates: box(i, y) } })
    }
  }
  const pt = (x, y) => ({ type: 'Point', coordinates: [LNG0 + x * W, LAT0 + y * H] })
  devices.push({ type: 'Feature', properties: { id: `SW-${f.level + 1}`, name: `Switch Lantai ${f.level + 1}`, type: 'switch', level: f.level, ip: `10.0.${f.level + 1}.2`, status: 'up', room: `R${f.level + 1}.A1` }, geometry: pt(0.5, 0.5) })
  for (let i = 0; i < 3; i++) {
    devices.push({ type: 'Feature', properties: { id: `AP-${f.level + 1}-${i + 1}`, name: `AP ${f.level + 1}.${i + 1}`, type: 'ap', level: f.level, ip: `10.0.${f.level + 1}.${10 + i}`, status: i === 2 && f.level === 1 ? 'down' : 'up', room: 'Koridor' }, geometry: pt(0.8 + i * 1.7, 1.5) })
  }
}
devices.push({ type: 'Feature', properties: { id: 'RT-1', name: 'Router Utama', type: 'router', level: 0, ip: '10.0.0.1', status: 'up', room: 'R1.B1' }, geometry: { type: 'Point', coordinates: [LNG0 + 0.5 * W, LAT0 + 2.5 * H] } })

const fc = (features) => JSON.stringify({ type: 'FeatureCollection', features }, null, 1)
writeFileSync('public/data/building.json', JSON.stringify({ id: 'gedung-a', name: 'Gedung A (contoh)', center: [LNG0 + 2.5 * W, LAT0 + 1.5 * H], zoom: 19, floors }, null, 2))
writeFileSync('public/data/rooms.geojson', fc(rooms))
writeFileSync('public/data/devices.geojson', fc(devices))
console.log(`rooms=${rooms.length} devices=${devices.length}`)
