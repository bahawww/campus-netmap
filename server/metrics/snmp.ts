import type { MetricsProvider } from './provider.ts'

// TODO(SNMP): implementasi MetricsProvider dari polling SNMP v3 (belum dikerjakan).
// - summary/devices: status dari sysUpTime + ping, latensi dari RTT, loss dari ICMP
// - links/throughput: ifHCInOctets/ifHCOutOctets per interface uplink, utilisasi = delta oktet / ifHighSpeed
// - device(): CPU (HOST-RESOURCES-MIB / CISCO-PROCESS-MIB), memori, ifTable untuk daftar port, sysDescr untuk model/firmware
// - events/anomalies: dari riwayat polling + model anomali (belum ada)
// - kredensial SNMP hanya di env server, jangan pernah dikirim ke frontend
// Setelah siap: daftarkan di PROVIDERS (server/metrics/index.ts) dan jalankan dengan METRICS_SOURCE=snmp.
export const snmpProvider: MetricsProvider | null = null
