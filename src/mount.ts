// Tempat perangkat dipasang di tampilan 3D. Kosong di data = bawaan per jenis.
import type { DeviceMount, DeviceProps, DeviceType } from './types'

export const DEFAULT_MOUNT: Record<DeviceType, DeviceMount> = { ap: 'ceiling', router: 'ceiling', switch: 'wall', patch: 'wall', server: 'floor', ups: 'floor' }
export const mountOf = (d: Pick<DeviceProps, 'type' | 'mount'>): DeviceMount => d.mount ?? DEFAULT_MOUNT[d.type]
// Pilihan di editor. Server dan UPS berdiri di lantai, jadi tidak punya pilihan ini.
export const canPickMount = (d: Pick<DeviceProps, 'type'>) => DEFAULT_MOUNT[d.type] !== 'floor'
export const MOUNTS: { value: NonNullable<DeviceProps['mount']>; label: string }[] = [{ value: 'ceiling', label: 'Plafon' }, { value: 'wall', label: 'Dinding' }]
