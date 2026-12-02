// Data Ringkasan dari store yang sama dengan halaman lain (peta, Perangkat, Alarm); satu hitungan dipakai panel dan peta.
import { useMemo } from 'react'
import { useAlarms } from './alarms'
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
  const alarms = useAlarms((s) => s.active)
  const maint = useAlarms((s) => s.maint)
  return useMemo(() => {
    if (!data) return null
    const devs = data.devices.features.map((f) => f.properties)
    const facts: Facts = { live, metrics, anomalies, latencyTarget, alarms, maint }
    return {
      counts: countStatus(devs, live),
      buildings: buildingStatuses(data.buildings, devs, facts),
      attention: attentionList(data.buildings, devs, facts),
    }
  }, [data, live, metrics, anomalies, latencyTarget, alarms, maint])
}
