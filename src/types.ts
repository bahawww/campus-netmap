import type { FeatureCollection, Point, Polygon } from 'geojson'

export type DeviceType = 'router' | 'switch' | 'ap' | 'server'

export interface Floor {
  level: number // mirip "layerIndex" di Steerpath: angka internal lantai
  name: string // label yang dilihat user
}

export interface Building {
  id: string
  name: string
  center: [number, number]
  outline: [number, number][] // denah gedung (ring terbuka); semua lantai/ruangan harus di dalamnya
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
  ports?: number // jumlah port fisik
  notes?: string
}

export interface RoomProps {
  id: string
  building: string
  locked?: boolean // terkunci: tidak bisa digeser/diubah/dihapus
  level: number
  kind: 'room' | 'corridor'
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
