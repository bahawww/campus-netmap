import { useEffect, useState } from 'react'
import type { Building, Devices, Rooms } from './types'

// Data statis dari public/data. Nanti bisa diganti fetch ke API backend.
export function useData() {
  const [data, setData] = useState<{ building: Building; rooms: Rooms; devices: Devices } | null>(null)
  useEffect(() => {
    const get = (f: string) => fetch(`${import.meta.env.BASE_URL}data/${f}`).then((r) => r.json())
    Promise.all([get('building.json'), get('rooms.geojson'), get('devices.geojson')]).then(
      ([building, rooms, devices]) => setData({ building, rooms, devices }),
    )
  }, [])
  return data
}
