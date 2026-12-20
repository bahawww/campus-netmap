// Data Ringkasan dari store yang sama dengan halaman lain (peta, Perangkat, Pemantauan); satu hitungan dipakai panel dan peta.
import { useMemo } from 'react'
import { useDataStore } from './dataStore'
import { countStatus, useLiveDevices } from './live'
import { useMetrics } from './metrics/client'
import { attentionList, buildingStatuses, type Facts } from './overview'

export function useOverview() {
  const data = useDataStore((s) => s.data)
  const live = useLiveDevices()
  const metrics = useMetrics((s) => s.devices)
  const anomalies = useMetrics((s) => s.anomalies)
  const latencyTarget = useMetrics((s) => s.summary?.latencyTarget)
  return useMemo(() => {
    if (!data) return null
    const devs = data.devices.features.map((f) => f.properties)
    const facts: Facts = { live, metrics, anomalies, latencyTarget }
    return {
      counts: countStatus(devs, live),
      buildings: buildingStatuses(data.buildings, devs, facts),
      attention: attentionList(data.buildings, devs, facts),
    }
  }, [data, live, metrics, anomalies, latencyTarget])
}
