import type { FeatureCollection, LineString, Point, Polygon } from 'geojson'

export type DeviceType = 'router' | 'switch' | 'ap' | 'server'

export interface Floor {
  color?: string // warna lantai (pelat lantai saat lantai ini dibuka)
  level: number // mirip "layerIndex" di Steerpath: angka internal lantai
  name: string // label yang dilihat user
}

export interface Building {
  color?: string // warna gedung di tampilan ringkasan/zoom jauh
  id: string
  name: string
  center: [number, number]
  outline: [number, number][] // denah gedung (ring terbuka); semua lantai/ruangan harus di dalamnya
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
  notes?: string
}

export interface RoomProps {
  id: string
  building: string
  color?: string // warna ruangan; kosong = warna bawaan sesuai jenis
  locked?: boolean // terkunci: tidak bisa digeser/diubah/dihapus
  level: number
  kind: 'room' | 'corridor' | 'stair' | 'void' // void = bukaan tanpa lantai (kotak ber-X)
  links?: string[] // tangga: id tangga/bordes lain yang terhubung secara logika (posisi tiap lantai bebas)
  flat?: boolean // bordes / ruang istirahat tanpa anak tangga (penghubung di tengah tangga)
  ramp?: boolean // landai (panah arah), bukan anak tangga
  toLevel?: number // khusus tangga: level lantai lain yang dihubungkan (tangga tampil di kedua lantai)
  axis?: boolean // tangga: anak tangga diputar 90° (lari sepanjang sisi pendek)
  rev?: boolean // tangga: ujung bawah/atas ditukar (panah naik berbalik)
  name: string
}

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
