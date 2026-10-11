import type { FeatureCollection, Point, Polygon } from 'geojson'

export type DeviceType = 'router' | 'switch' | 'ap'

export interface Floor {
  level: number // mirip "layerIndex" di Steerpath: angka internal lantai
  name: string // label yang dilihat user
}

export interface Building {
  id: string
  name: string
  center: [number, number]
  zoom: number
  floors: Floor[]
}

export interface DeviceProps {
  id: string
  name: string
  type: DeviceType
  level: number
  ip: string
  status: 'up' | 'down'
  room: string
}

export interface RoomProps {
  level: number
  kind: 'room' | 'corridor'
  name: string
}

export type Devices = FeatureCollection<Point, DeviceProps>
export type Rooms = FeatureCollection<Polygon, RoomProps>
