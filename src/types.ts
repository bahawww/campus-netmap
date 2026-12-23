import type { FeatureCollection, LineString, Point, Polygon } from 'geojson'

export type DeviceType = 'router' | 'switch' | 'ap' | 'server' | 'ups' | 'patch'
export type DeviceMount = 'ceiling' | 'wall' | 'floor'
export type DeviceVendor = 'generic' | 'mikrotik' | 'cisco' | 'librenms'
export type WifiBand = '2.4' | '5' | '6'
export type WallMaterial = 'drywall' | 'brick' | 'concrete' | 'glass'
export type FacadeMode = 'auto' | 'glass' | 'none'
export type ColumnMode = 'auto' | 'corners' | 'none'

export interface Floor {
  color?: string // warna lantai (pelat lantai saat lantai ini dibuka)
  level: number // mirip "layerIndex" di Steerpath: angka internal lantai
  name: string // label yang dilihat user
  height?: number // tinggi lantai ke lantai (m); kosong = 3,5 m. Dipakai untuk kabel antar lantai dan jumlah anak tangga
  slabDb?: number // redaman pelat antar lantai (dB, 0..40); kosong = 14 dB
  plan?: FloorPlan // denah latar untuk dijiplak (hanya tampil di mode edit)
  outline?: [number, number][] // bentuk lantai ini (ring terbuka) bila beda dari gedung; kosong = ikut denah gedung. Selalu di dalam denah gedung
}

// Denah latar (gambar impor): file di server (/api/plans/<file>), posisi di peta
export interface FloorPlan {
  file: string
  center: [number, number]
  width: number // lebar gambar di peta (m); tinggi = width × ratio
  ratio: number // tinggi / lebar gambar (piksel)
  rot: number // derajat, searah jarum jam
  opacity: number // 0..1
  hidden?: boolean
  locked?: boolean // gambar dikunci: tanpa handle sudut dan tanpa geser
  corners?: [[number, number], [number, number], [number, number], [number, number]] // pin sudut (kiri-atas, kanan-atas, kanan-bawah, kiri-bawah); bila ada menimpa center/width/rot
}

export interface Building {
  color?: string // warna gedung di tampilan ringkasan/zoom jauh
  facade?: FacadeMode // fasad kaca eksterior 3D: 'auto' (gedung >= 3 lantai berruangan, skip void/tangga/pintu) | 'glass' | 'none'
  columns?: ColumnMode // kolom struktur 3D: 'auto' (sudut utama + bentang panjang, >= 2 lantai) | 'corners' | 'none'
  id: string
  name: string
  site?: string
  center: [number, number]
  outline: [number, number][] // denah gedung = selubung semua lantai (ring terbuka); bentuk lantai (Floor.outline) dan ruangan harus di dalamnya
  holes?: [number, number][][] // halaman dalam (gedung donat): ring terbuka, bukan bagian gedung; ruangan/perangkat tidak boleh di sini
  zoom: number
  floors: Floor[]
}

export interface DeviceProps {
  id: string
  building: string
  name: string
  type: DeviceType
  level: number
  ip: string
  status: 'up' | 'down'
  room: string
  model?: string
  mac?: string
  sim?: boolean // status dipaksa manual (simulasi / data dummy): mengalahkan hasil ping
  ports?: number // jumlah port fisik
  portInfo?: Record<string, { vlan?: string; note?: string }> // keterangan per nomor port ("1", "2", …)
  txPower?: number // AP: daya pancar (dBm), bawaan 20
  poeBudgetW?: number // switch: anggaran daya PoE (W, 0..2000)
  poeDrawW?: number // perangkat: konsumsi daya PoE (W, 0..100); kosong = bawaan per jenis (AP 15 W)
  band?: WifiBand // AP: pita frekuensi (2.4 / 5 / 6 GHz)
  channel?: number // AP: kanal WiFi (1..233)
  notes?: string
  librenms?: string // hostname atau device_id di LibreNMS bila tidak cocok otomatis lewat IP/nama
  rack?: string // nama rak di ruang server MDF/IDF (≤ 40 karakter)
  uPos?: number // posisi dasar rak dalam U (1..52)
  uHeight?: number // tinggi perangkat dalam U (1..10, bawaan 1)
  rackFace?: 'front' | 'rear' // sisi pemasangan rak (bawaan 'front')
  mount?: Exclude<DeviceMount, 'floor'> // tempat pasang di 3D; kosong = bawaan per jenis (src/mount.ts)
  vendor?: DeviceVendor
  poweredBy?: string
  mgmtVlan?: number
  capacityVa?: number
  runtimeMin?: number
}

export interface RoomProps {
  id: string
  building: string
  color?: string // warna ruangan; kosong = warna bawaan sesuai jenis
  locked?: boolean // terkunci: tidak bisa digeser/diubah/dihapus
  level: number
  kind: 'room' | 'corridor' | 'stair' | 'void' // void = bukaan tanpa lantai (kotak ber-X)
  stair?: string // tangga: id tangga; tiap lantai yang dilalui menyimpan satu salinan dengan jejak sama (lihat src/stairs.ts)
  shape?: StairShape // tangga: bentuk dikunci pengguna; kosong = Otomatis (dipilih dari ukuran jejak dan tinggi lantai)
  ramp?: boolean // landai (panah arah), bukan anak tangga
  axis?: boolean // tangga: anak tangga diputar 90° (lari sepanjang sisi pendek)
  rev?: boolean // tangga: ujung bawah/atas ditukar (panah naik berbalik)
  code?: string // nomor/kode ruang, mis. "B.201"
  use?: string // fungsi ruang, mis. Lab, Kelas, Ruang server
  capacity?: number // kapasitas orang
  wallMat?: WallMaterial // material tembok untuk redaman RF
  walls3d?: boolean // tembok di 3D; kosong = ada (ruangan & koridor). Tidak memengaruhi redaman RF
  name: string
}

export type StairShape = 'straight' | 'landing' | 'u' // lurus, lurus + bordes di tengah, U (dua lajur + bordes di ujung)

export type Devices = FeatureCollection<Point, DeviceProps>
export type Rooms = FeatureCollection<Polygon, RoomProps>

export type LinkKind = 'utp' | 'fiber' | 'wireless'

// Kabel/koneksi antar dua perangkat (id perangkat)
export interface Link {
  id: string
  a: string
  b: string
  kind: LinkKind
  via?: [number, number][] // titik belok manual
  route?: 'straight' | 'orth' // orth = otomatis bersiku (Z) bila tanpa titik belok manual
  portA?: string
  portB?: string
  label?: string
  speedMbps?: number
  mode?: 'access' | 'trunk'
  vlans?: number[]
}

export interface VlanDef {
  id: string
  vid: number
  name: string
  cidr?: string
  gateway?: string
  color?: string
  building?: string
}

export interface SiteConfig {
  name: string
  shortName: string
  slaTarget?: number
  externalLinks?: { web?: string; ssh?: string; configBackup?: string }
}

// Pintu: garis pendek di sisi ruangan induk (room = id ruangan); ikut bergerak bersama ruangannya
export interface DoorProps {
  id: string
  building: string
  level: number
  room: string
  width: number // meter
  open?: boolean // digambar terbuka (daun + busur ayun)
  flip?: boolean // engsel di ujung satunya
  out?: boolean // ayun ke luar ruangan
}
export type Doors = FeatureCollection<LineString, DoorProps>
