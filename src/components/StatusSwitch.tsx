import { useDataStore } from '../dataStore'
import { Dot } from '../formwork/ui'
import type { DeviceProps } from '../types'
import { Segmented } from './ui/Segmented'

type SimMode = 'ping' | 'up' | 'down'

// Sakelar status perangkat untuk data dummy / simulasi: Ping (ikut hasil ping server) · UP · DOWN (dipaksa, mengalahkan hasil ping)
export default function StatusSwitch({ dev }: { dev: DeviceProps }) {
  const updateDevice = useDataStore((s) => s.updateDevice)
  const mode: SimMode = dev.sim ? dev.status : 'ping'
  const set = (m: SimMode) => updateDevice(dev.id, m === 'ping' ? { sim: undefined } : { sim: true, status: m })
  return (
    <Segmented
      label="Status perangkat (simulasi)"
      title="Ping = ikut hasil ping server. UP / DOWN = dipaksa (simulasi untuk data dummy)."
      value={mode}
      onChange={set}
      size="sm"
      className="my-1"
      options={[
        { value: 'ping', label: 'Ping' },
        { value: 'up', label: <><Dot tone="success" />Normal</>, tone: 'success' },
        { value: 'down', label: <><Dot tone="error" />Mati</>, tone: 'error' },
      ]}
    />
  )
}
