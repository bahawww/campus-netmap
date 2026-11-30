import { useDataStore } from '../dataStore'
import type { DeviceProps } from '../types'
import { seg, segBtn } from '../ui'

// Sakelar status perangkat untuk data dummy / simulasi: Ping (ikut hasil ping server) · UP · DOWN (dipaksa, mengalahkan hasil ping)
export default function StatusSwitch({ dev }: { dev: DeviceProps }) {
  const updateDevice = useDataStore((s) => s.updateDevice)
  const mode = dev.sim ? dev.status : 'ping'
  const set = (m: 'ping' | 'up' | 'down') => updateDevice(dev.id, m === 'ping' ? { sim: undefined } : { sim: true, status: m })
  return (
    <div className={`${seg} my-1`} role="group" aria-label="Status perangkat (simulasi)" title="Ping = ikut hasil ping server. UP / DOWN = dipaksa (simulasi untuk data dummy).">
      <button className={segBtn(mode === 'ping')} onClick={() => set('ping')}>Ping</button>
      <button className={segBtn(mode === 'up', 'up')} onClick={() => set('up')}>UP</button>
      <button className={segBtn(mode === 'down', 'down')} onClick={() => set('down')}>DOWN</button>
    </div>
  )
}
