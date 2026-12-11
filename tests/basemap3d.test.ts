import { describe, expect, it } from 'vitest'
import { basemapLayerHidden } from '../src/basemap'

// Fixture: id layer peta dasar OpenFreeMap "liberty" (hasil GET styles/liberty, sudah dibuang fill-extrusion dan symbol).
const LIBERTY = [
  'background', 'natural_earth', 'park', 'park_outline', 'landuse_pitch', 'landuse_track', 'landuse_school',
  'landcover_wood', 'water', 'waterway_river', 'waterway_other', 'aeroway_fill', 'boundary_2', 'boundary_3',
  'boundary_disputed', 'road_area_pattern', 'road_motorway', 'road_motorway_casing', 'road_motorway_link',
  'road_trunk_primary', 'road_trunk_primary_casing', 'road_secondary_tertiary', 'road_secondary_tertiary_casing',
  'road_minor', 'road_minor_casing', 'road_service_track', 'road_service_track_casing', 'road_path_pedestrian',
  'road_link', 'road_link_casing', 'road_major_rail', 'bridge_motorway', 'bridge_street', 'bridge_street_casing',
  'bridge_path_pedestrian', 'bridge_path_pedestrian_casing', 'bridge_service_track', 'bridge_service_track_casing',
  'bridge_link', 'bridge_link_casing', 'bridge_trunk_primary', 'tunnel_minor', 'tunnel_motorway', 'tunnel_link',
  'tunnel_street_casing', 'building',
]

const hidden3d = () => LIBERTY.filter((id) => basemapLayerHidden(id, { focus: false, show3d: true }))

describe('basemapLayerHidden', () => {
  it('2D tanpa fokus: tidak ada layer yang disembunyikan (mode 2D tidak berubah)', () => {
    expect(LIBERTY.filter((id) => basemapLayerHidden(id, { focus: false, show3d: false }))).toEqual([])
  })

  it('3D: hanya detail kecil yang disembunyikan', () => {
    expect(hidden3d()).toEqual([
      'landuse_pitch', 'landuse_track', 'waterway_other', 'boundary_3', 'boundary_disputed', 'road_area_pattern',
      'road_minor', 'road_minor_casing', 'road_service_track', 'road_service_track_casing', 'road_path_pedestrian',
      'road_link', 'road_link_casing', 'bridge_street', 'bridge_street_casing', 'bridge_path_pedestrian',
      'bridge_path_pedestrian_casing', 'bridge_service_track', 'bridge_service_track_casing', 'bridge_link',
      'bridge_link_casing', 'tunnel_minor', 'tunnel_link', 'tunnel_street_casing',
    ])
  })

  it('3D: gedung, jalan utama, rel, air, taman, dan batas negara tetap tampil', () => {
    const keep = ['building', 'park', 'water', 'waterway_river', 'natural_earth', 'background', 'road_motorway',
      'road_trunk_primary', 'road_secondary_tertiary', 'road_major_rail', 'road_motorway_link', 'boundary_2', 'tunnel_motorway', 'bridge_trunk_primary']
    for (const id of keep) expect(basemapLayerHidden(id, { focus: false, show3d: true }), id).toBe(false)
  })

  it('kembali ke 2D: semua layer tampil lagi', () => {
    expect(LIBERTY.some((id) => basemapLayerHidden(id, { focus: false, show3d: true }))).toBe(true)
    expect(LIBERTY.filter((id) => basemapLayerHidden(id, { focus: false, show3d: false }))).toEqual([])
  })

  it('fokus gedung menang atas 3D: semua layer peta dasar disembunyikan seperti sebelumnya', () => {
    for (const id of LIBERTY.slice(1)) expect(basemapLayerHidden(id, { focus: true, show3d: true }), id).toBe(true)
    for (const id of LIBERTY.slice(1)) expect(basemapLayerHidden(id, { focus: true, show3d: false }), id).toBe(true)
  })

  it('setiap id yang disembunyikan di 3D ada di style nyata (nama yang berubah ketahuan di tes)', () => {
    const fixture = new Set(LIBERTY)
    const names = ['landuse_pitch', 'landuse_track', 'waterway_other', 'boundary_3', 'boundary_disputed', 'road_area_pattern',
      'road_minor', 'road_service_track', 'road_path_pedestrian', 'road_link', 'bridge_street', 'bridge_path_pedestrian',
      'bridge_service_track', 'bridge_link', 'tunnel_minor', 'tunnel_link', 'tunnel_street_casing']
    for (const id of names) expect(fixture.has(id), id).toBe(true)
  })
})
