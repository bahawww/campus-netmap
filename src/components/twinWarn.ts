import { useEffect, useMemo, useState } from 'react'
import { librenms, useLive, useLiveDevices, useReplay, type LnmsDevice } from '../live'
import { useMetrics } from '../metrics/client'
import { buildTelemetrySnapshot, deviceTelemetryStatus } from '../telemetry'
import type { DeviceProps } from '../types'

const LNMS_POLL_MS = 60_000
let lnmsCache: Record<string, LnmsDevice> | undefined
let lnmsAt = 0
let lnmsInflight: Promise<Record<string, LnmsDevice> | undefined> | null = null
const lnmsSubs = new Set<() => void>()
let lnmsTimer: ReturnType<typeof setInterval> | undefined

function fetchLnmsShared() {
  if (lnmsInflight) return lnmsInflight
  lnmsInflight = librenms()
    .then(
      (res) => {
        lnmsCache = res.enabled ? res.devices : undefined
        lnmsAt = Date.now()
        lnmsSubs.forEach((cb) => cb())
        return lnmsCache
      },
      () => undefined,
    )
    .finally(() => {
      lnmsInflight = null
    })
  return lnmsInflight
}

function useSharedLnms(active: boolean): Record<string, LnmsDevice> | undefined {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!active) return
    const cb = () => setTick((n) => n + 1)
    lnmsSubs.add(cb)
    if (Date.now() - lnmsAt >= LNMS_POLL_MS) void fetchLnmsShared()
    if (!lnmsTimer) {
      lnmsTimer = setInterval(() => {
        if (lnmsSubs.size > 0 && !document.hidden) void fetchLnmsShared()
      }, LNMS_POLL_MS)
    }
    return () => {
      lnmsSubs.delete(cb)
      if (lnmsSubs.size === 0 && lnmsTimer) {
        clearInterval(lnmsTimer)
        lnmsTimer = undefined
      }
    }
  }, [active])
  return active ? lnmsCache : undefined
}

// Perangkat berstatus Peringatan (hidup tapi menurun: skor anomali, latensi, paket hilang, RTT live, atau port down LibreNMS)
// untuk panel dan pil Digital twin. Aturan sama dengan warna peta (deviceTelemetryStatus), dengan satu cache LibreNMS bersama.
export function useWarnIds(
  devs: readonly Pick<DeviceProps, 'id' | 'status' | 'sim'>[],
  lnmsOverride?: Readonly<Record<string, Pick<LnmsDevice, 'ports'>>>,
): Set<string> {
  const live = useLiveDevices()
  const liveRtt = useLive((s) => (s.enabled ? s.devices : undefined))
  const source = useLive((s) => s.source)
  const mDevices = useMetrics((s) => s.devices)
  const replay = useReplay((s) => s.on && s.t !== null)
  const sharedLnms = useSharedLnms(source === 'librenms' && !replay && lnmsOverride === undefined)
  const activeLnms = source === 'librenms' && !replay ? (lnmsOverride ?? sharedLnms) : lnmsOverride
  return useMemo(() => {
    if (replay) return new Set<string>()
    const snap = buildTelemetrySnapshot(mDevices, undefined, activeLnms, liveRtt)
    return new Set(devs.filter((d) => deviceTelemetryStatus(d, live, snap) === 'warn').map((d) => d.id))
  }, [devs, live, liveRtt, mDevices, activeLnms, replay])
}
