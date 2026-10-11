import { useDataStore } from '../dataStore'
import type { DeviceProps } from '../types'

// Sakelar status perangkat untuk data dummy / simulasi: Ping (ikut hasil ping server) · UP · DOWN (dipaksa, mengalahkan hasil ping)
export default function StatusSwitch({ dev }: { dev: DeviceProps }) {
  const updateDevice = useDataStore((s) => s.updateDevice)
  const mode = dev.sim ? dev.status : 'ping'
  const set = (m: 'ping' | 'up' | 'down') => updateDevice(dev.id, m === 'ping' ? { sim: undefined } : { sim: true, status: m })
  return (
    <div className="seg" role="group" aria-label="Status perangkat (simulasi)" title="Ping = ikut hasil ping server. UP / DOWN = dipaksa (simulasi untuk data dummy).">
      <button className={mode === 'ping' ? 'on' : ''} onClick={() => set('ping')}>Ping</button>
      <button className={mode === 'up' ? 'on up' : ''} onClick={() => set('up')}>UP</button>
      <button className={mode === 'down' ? 'on down' : ''} onClick={() => set('down')}>DOWN</button>
    </div>
  )
}
