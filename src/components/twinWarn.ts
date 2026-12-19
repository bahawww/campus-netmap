import { useMemo } from 'react'
import { useLiveDevices, useReplay } from '../live'
import { useMetrics } from '../metrics/client'
import { buildTelemetrySnapshot, deviceTelemetryStatus } from '../telemetry'
import type { DeviceProps } from '../types'

// Perangkat berstatus Peringatan (hidup tapi menurun: skor anomali, latensi, paket hilang) untuk panel dan pil Digital twin.
// Aturan sama dengan warna peta (deviceTelemetryStatus), tanpa polling LibreNMS kedua: cukup metrik /api yang sudah dimuat.
export function useWarnIds(devs: readonly Pick<DeviceProps, 'id' | 'status' | 'sim'>[]): Set<string> {
  const live = useLiveDevices()
  const mDevices = useMetrics((s) => s.devices)
  const replay = useReplay((s) => s.on && s.t !== null)
  return useMemo(() => {
    if (replay) return new Set<string>()
    const snap = buildTelemetrySnapshot(mDevices)
    return new Set(devs.filter((d) => deviceTelemetryStatus(d, live, snap) === 'warn').map((d) => d.id))
  }, [devs, live, mDevices, replay])
}
