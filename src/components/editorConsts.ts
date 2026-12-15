import type { DeviceType, LinkKind } from '../types'
import { LINK_KIND_LABEL } from '../labels'

// Daftar pilihan di panel editor (dipakai EditorPanel dan inspectors)
export const DEVICES: { id: DeviceType; label: string }[] = [{ id: 'router', label: 'Router' }, { id: 'switch', label: 'Switch' }, { id: 'ap', label: 'AP' }, { id: 'server', label: 'Server' }]


// Preset model perangkat: mengisi jenis, model, jumlah port, dan catatan
export const PRESETS: { label: string; type: DeviceType; model: string; ports: number; notes: string }[] = [
  { label: 'MikroTik hAP lite (RB941-2nD-TC)', type: 'router', model: 'MikroTik RB941-2nD-TC', ports: 4, notes: '4x Ethernet 10/100, WiFi 2.4 GHz 802.11b/g/n, RouterOS L4' },
  { label: 'MikroTik hEX (RB750Gr3)', type: 'router', model: 'MikroTik RB750Gr3', ports: 5, notes: '5x Gigabit Ethernet, RouterOS L4' },
  { label: 'MikroTik CRS326-24G-2S+', type: 'switch', model: 'MikroTik CRS326-24G-2S+RM', ports: 26, notes: '24x Gigabit + 2x SFP+' },
  { label: 'TP-Link TL-SG1024D', type: 'switch', model: 'TP-Link TL-SG1024D', ports: 24, notes: '24x Gigabit unmanaged' },
  { label: 'MikroTik cAP ac', type: 'ap', model: 'MikroTik RBcAPGi-5acD2nD', ports: 2, notes: 'Dual-band 802.11ac, 2x Gigabit' },
  { label: 'Ubiquiti UniFi U6-Lite', type: 'ap', model: 'Ubiquiti U6-Lite', ports: 1, notes: 'WiFi 6, PoE' },
  { label: 'Server rack 1U', type: 'server', model: 'Server 1U', ports: 2, notes: '' },
]
export const LINKS: { id: LinkKind; label: string }[] = (['utp', 'fiber', 'wireless'] as const).map((id) => ({ id, label: LINK_KIND_LABEL[id] }))
