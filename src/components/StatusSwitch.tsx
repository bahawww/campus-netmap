import { useDataStore } from '../dataStore'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import type { DeviceProps } from '../types'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'

type SimMode = 'ping' | 'up' | 'down'

// Sakelar status perangkat untuk data dummy / simulasi: Ping (ikut hasil ping server) · UP · DOWN (dipaksa, mengalahkan hasil ping)
export default function StatusSwitch({ dev }: { dev: DeviceProps }) {
  const updateDevice = useDataStore((s) => s.updateDevice)
  const mode: SimMode = dev.sim ? dev.status : 'ping'
  const set = (m: SimMode) => updateDevice(dev.id, m === 'ping' ? { sim: undefined } : { sim: true, status: m })
  return (
    <div className="my-1">
      <SegmentedControl label="Status perangkat (simulasi)" value={mode} onChange={(v) => set(v as SimMode)} size="sm">
        <SegmentedControlItem value="ping" label="Ping" />
        <SegmentedControlItem value="up" label="Normal" icon={<StatusDot variant="success" label="Normal" />} />
        <SegmentedControlItem value="down" label="Mati" icon={<StatusDot variant="error" label="Mati" />} />
      </SegmentedControl>
    </div>
  )
}
