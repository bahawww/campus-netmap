// Panduan terstruktur, cookbook JSON, dan prompt alur kerja untuk server MCP Campus NetMap.
// Dirancang khusus agar model AI ringan (bukan frontier) langsung paham sistem, aturan, dan bisa menyunting peta dengan aman.

export const MCP_INSTRUCTIONS = [
  'Campus NetMap = Digital Twin jaringan kampus 2D/3D + Topologi + Pemantauan Live + Editor Peta.',
  'Mulai dengan get_campus_overview untuk memahami seluruh gedung, status live, alarm akar, dan kesehatan peta dalam 1 panggilan.',
  'Alur Digital Twin: panggil get_floor(buildingId, level, asciiMap: true) untuk melihat denah, ukuran meter lokal (localM: x timur, y utara dari sudut barat daya gedung), boundsM tiap ruangan, dan area kosong.',
  'Alur Topologi & Gangguan: get_topology -> trace_path(from, to) / analyze_impact(devices) / get_live_status / get_device_details(device).',
  'Alur Edit Peta (selalu 2 tahap): 1) plan_changes(ops[]) untuk dry run tanpa mengubah peta; 2) periksa diff & peringatan, lalu apply_changes(planToken) yang otomatis menyimpan versi backup sebelum menulis.',
  'Tips penting untuk edit tanpa error: pakai rectM: { x, y, widthM, depthM } untuk ruangan/koridor/tangga (tanpa hitung 4 titik poligon), pakai at: { room: "<nama/ID>" } agar perangkat ditaruh otomatis di dalam ruangan, kosongkan ip agar IPv4 bebas diisi otomatis, dan pakai ID dari candidates bila nama ambigu.',
  'Baca resource netmap://guide untuk aturan lengkap dan netmap://cookbook untuk contoh JSON siap pakai.',
].join('\n')

export const MCP_GUIDE_MD = `# Panduan Sistem Campus NetMap (untuk Agen AI)

## 1. Model Data
Hierarki utama peta kampus:
- **Gedung (buildings)**: punya \`id\`, \`name\` (unik), \`outline\` (poligon WGS84), \`sizeM\`, dan daftar \`floors[]\` dengan \`level\` berurutan \`0..n-1\` (0 = lantai terbawah).
- **Ruangan (rooms)**: berada di satu gedung & lantai. Jenis (\`kind\`):
  - \`room\`: ruang kelas, lab, kantor, ruang server (boleh berisi perangkat & pintu).
  - \`corridor\`: lorong/koridor (boleh berisi perangkat & pintu).
  - \`stair\`: tangga antar lantai (dibuat lewat \`add_stair\`, berbagi \`stair\` ID di setiap lantai yang dilalui; tidak boleh berisi perangkat).
  - \`void\`: bukaan lantai / atrium (tidak boleh berisi perangkat).
- **Pintu (doors)**: garis menempel di sisi tembok ruangan. Pasang mudah lewat \`add_door\` (cukup sebut \`room\`, opsional \`wall: "n"|"s"|"e"|"w"\`, otomatis mencari sisi koridor bila kosong).
- **Perangkat (devices)**: jenis \`router\`, \`switch\`, \`ap\`, \`server\`. Wajib berada di dalam poligon \`room\` atau \`corridor\`. Nama dan IPv4 harus unik.
- **Kabel (links)**: menghubungkan dua perangkat berbeda. Jenis: \`utp\` (batas rekomendasi ≤ 100 m termasuk naik/turun lantai), \`fiber\`, \`wireless\`.

## 2. Sistem Koordinat (Jangan Menebak!)
- Setiap gedung punya koordinat **meter lokal (\`localM\`)**: origin \`[0, 0]\` di sudut barat daya (kiri bawah) kotak batas denah gedung.
  - \`x\` = meter ke timur (kanan), \`y\` = meter ke utara (atas).
- Panggil \`get_floor(buildingId, level, asciiMap: true)\` untuk melihat:
  - \`bbox.localM\`: \`[minX, minY, maxX, maxY]\` batas aman denah.
  - \`rooms[].boundsM\`: \`{ x, y, widthM, depthM }\` tiap ruangan yang sudah ada.
  - \`asciiMap\`: denah visual 2D agar mudah melihat ruang kosong.
- Untuk membuat ruangan/koridor persegi panjang, **selalu pilih \`rectM: { x, y, widthM, depthM }\`** (jauh lebih aman daripada menghitung 4 titik \`polygonM\`).
- Untuk menempatkan perangkat di dalam ruangan, **selalu pilih \`at: { room: "<ID atau nama>" }\`** tanpa koordinat (server otomatis memilih titik kosong di dalam ruangan agar tidak menumpuk).

## 3. Peta Tool Berdasarkan Tugas

### Eksplorasi & Digital Twin
- \`get_campus_overview\`: ringkasan satu layar seluruh kampus (gedung, live status, alarm, kesehatan peta).
- \`list_buildings\`: daftar lengkap gedung + jumlah lantai, ruangan, perangkat, pintu, ukuran meter.
- \`get_floor\`: isi lengkap satu lantai (ruangan + \`boundsM\`, perangkat, pintu, kabel, opsional \`asciiMap: true\`).
- \`find_devices\`: cari perangkat menurut ID, nama, IP, MAC, model, atau ruangan.
- \`get_device_details\`: inspeksi 1 panggilan lengkap satu perangkat (lokasi, status live, port, PoE, RF, kabel, uplink ke router inti, dampak jika mati).

### Topologi, Pemantauan & Diagnostik
- \`get_topology\`: graf topologi kampus/gedung (router inti, backbone, perangkat terisolasi tanpa kabel, derajat/port tiap simpul).
- \`trace_path\`: jalur kabel terpendek antar dua perangkat (hop, panjang \`cableM\`, status DOWN di tengah jalur).
- \`analyze_impact\`: simulasi blast radius bila perangkat/kabel tertentu mati (single point of failure, jumlah AP/switch/gedung terdampak).
- \`get_live_status\`: status UP/DOWN live, alarm aktif, dan korelasi akar masalah (\`rootCauseGroups\` memisahkan penyebab utama vs perangkat anak yang ikut mati).

### Validasi & Edit Peta Aman
- \`validate_map\`: audit peta (perangkat di luar ruangan, IP/nama ganda, port penuh, UTP > 100 m, ukuran tangga).
- \`suggest_fixes\`: mengubah peringatan \`validate_map\` menjadi daftar \`suggestedOps\` yang siap dikirim ke \`plan_changes\`.
- \`plan_changes\`: dry run hingga 200 op berurutan pada salinan peta (op berikutnya boleh merujuk entitas yang baru dibuat di op sebelumnya). Mengembalikan \`diff\`, \`warnings\`, dan \`planToken\` (10 menit).
- \`apply_changes\`: menerapkan \`planToken\` dalam satu transaksi atomik. Server otomatis menyimpan versi backup \`Sebelum edit AI: …\` yang bisa dilihat lewat \`list_versions\`.

## 4. Aturan Keselamatan & Pemulihan Error
- Bila error menyebut \`ambigu\`, ambil \`id\` dari \`candidates\` dan ulangi.
- Bila menghapus perangkat berkabel, tambahkan \`withLinks: true\`.
- Bila menghapus ruangan berperangkat, tambahkan \`withDevices: true\`.
- Bila menghapus lantai/gedung berisi, tambahkan \`withContents: true\`.
- Jangan menebak nama gedung/lantai/ruangan: cek dulu lewat \`get_campus_overview\` atau \`get_floor\`.
`

export const MCP_COOKBOOK_MD = `# Cookbook Resep JSON Campus NetMap MCP

Gunakan contoh di bawah ini sebagai template langsung saat memanggil \`plan_changes\`.

## Resep 1: Pasang AP baru di ruangan & sambungkan ke Switch
\`\`\`json
{
  "ops": [
    {
      "op": "add_device",
      "name": "AP Lab Jaringan",
      "type": "ap",
      "building": "GKT",
      "level": 0,
      "at": { "room": "Lab Jaringan" },
      "model": "UniFi U6-Pro",
      "band": "5",
      "poeDrawW": 13
    },
    {
      "op": "add_link",
      "a": "AP Lab Jaringan",
      "b": "SW-GKT-L1",
      "kind": "utp",
      "portB": "ge-0/0/12",
      "route": "orth"
    }
  ]
}
\`\`\`

## Resep 2: Gambar denah lantai lengkap (koridor + 2 ruangan + pintu + tangga + perangkat)
\`\`\`json
{
  "ops": [
    {
      "op": "add_room",
      "building": "Gedung Baru",
      "level": 0,
      "name": "Koridor Utama",
      "kind": "corridor",
      "rectM": { "x": 0, "y": 6, "widthM": 20, "depthM": 3 }
    },
    {
      "op": "add_room",
      "building": "Gedung Baru",
      "level": 0,
      "name": "Ruang Server",
      "code": "SRV-01",
      "use": "Ruang server",
      "wallMat": "concrete",
      "rectM": { "x": 0, "y": 0, "widthM": 6, "depthM": 6 }
    },
    {
      "op": "add_room",
      "building": "Gedung Baru",
      "level": 0,
      "name": "Lab Komputer 1",
      "code": "LAB-01",
      "use": "Laboratorium",
      "rectM": { "x": 6, "y": 0, "widthM": 10, "depthM": 6 }
    },
    {
      "op": "add_door",
      "building": "Gedung Baru",
      "level": 0,
      "room": "Ruang Server",
      "widthM": 1.0
    },
    {
      "op": "add_door",
      "building": "Gedung Baru",
      "level": 0,
      "room": "Lab Komputer 1",
      "widthM": 1.2
    },
    {
      "op": "add_stair",
      "building": "Gedung Baru",
      "fromLevel": 0,
      "toLevel": 1,
      "name": "Tangga Timur",
      "atM": [18, 2]
    },
    {
      "op": "add_device",
      "name": "SW-Baru-L1",
      "type": "switch",
      "building": "Gedung Baru",
      "level": 0,
      "at": { "room": "Ruang Server" },
      "ports": 24,
      "poeBudgetW": 370
    },
    {
      "op": "add_device",
      "name": "AP-Baru-Lab1",
      "type": "ap",
      "building": "Gedung Baru",
      "level": 0,
      "at": { "room": "Lab Komputer 1" }
    },
    {
      "op": "add_link",
      "a": "SW-Baru-L1",
      "b": "AP-Baru-Lab1",
      "kind": "utp",
      "portA": "ether1"
    }
  ]
}
\`\`\`

## Resep 3: Ubah ukuran ruangan & ganti kabel UTP panjang ke Fiber
\`\`\`json
{
  "ops": [
    {
      "op": "update_room",
      "building": "GKT",
      "level": 0,
      "room": "Lab 1",
      "set": { "rectM": { "x": 0, "y": 0, "widthM": 10, "depthM": 7 }, "use": "Laboratorium" }
    },
    {
      "op": "update_link",
      "a": "RT-1",
      "b": "SW-GKT-L1",
      "set": { "kind": "fiber", "route": "orth", "label": "Backbone GKT" }
    }
  ]
}
\`\`\`

## Resep 4: Alur Diagnosis Gangguan (Baca Saja)
1. Panggil \`get_live_status(status: "down")\` -> lihat \`rootCauseGroups\` untuk penyebab utama.
2. Panggil \`analyze_impact(devices: ["<root_id>"])\` -> hitung total AP/switch/gedung terdampak.
3. Panggil \`trace_path(from: "<core_router>", to: "<device_bermasalah>")\` -> cek hop mana yang putus/mati.
4. Panggil \`get_device_details(device: "<root_id>")\` -> dapatkan lokasi fisik (gedung, lantai, ruangan, rak, port) untuk dikirim ke teknisi.

## Resep 5: Audit & Perbaikan Otomatis Peta
1. Panggil \`suggest_fixes(building: "<nama gedung>")\`.
2. Kirim daftar \`suggestedOps[].op\` ke \`plan_changes\`.
3. Tampilkan \`summary\` dan \`diff\` ke pengguna, lalu jalankan \`apply_changes(planToken)\` setelah disetujui.
`

export function promptDesignFloor(building: string, level: string, goal: string) {
  return [
    `Tugas: Rancang dan terapkan tata letak lantai ${level} di gedung "${building}" sesuai kebutuhan berikut: ${goal}`,
    '',
    'Ikuti langkah-langkah ini secara berurutan (jangan menebak koordinat):',
    `1. Panggil get_floor(buildingId: "${building}", level: ${/^\d+$/.test(level.trim()) ? Number(level.trim()) : JSON.stringify(level)}, asciiMap: true) untuk melihat ukuran lantai (floorSizeM), batas bbox.localM, dan ruangan yang sudah ada (boundsM).`,
    '2. Rencanakan tata letak dalam koordinat meter lokal (localM) dengan rectM: { x, y, widthM, depthM } supaya semua ruangan & koridor berada di dalam batas outline dan tidak saling tumpang tindih.',
    '3. Pasang pintu memakai add_door (biarkan wall kosong agar otomatis menghadap koridor). Jika ada tangga antar lantai, pakai add_stair dengan atM atau rectM.',
    '4. Pasang perangkat jaringan (switch/AP/router/server) memakai at: { room: "<nama ruangan>" } agar ditaruh otomatis di dalam ruangan, lalu hubungkan dengan add_link.',
    '5. Panggil plan_changes(ops) untuk dry run. Jika ada error, baca field hint & candidates lalu perbaiki rencana sampai ok: true.',
    '6. Ringkas diff dan peringatan ke pengguna. Setelah disetujui (atau bila pengguna meminta langsung terapkan), panggil apply_changes(planToken).',
  ].join('\n')
}

export function promptTroubleshootOutage(building?: string, device?: string) {
  return [
    `Tugas: Diagnosis gangguan jaringan${device ? ` pada perangkat "${device}"` : ''}${building ? ` di gedung "${building}"` : ' di seluruh kampus'}.`,
    '',
    'Ikuti langkah diagnosis terstruktur:',
    `1. Panggil get_live_status(${building ? `building: "${building}", ` : ''}status: "down") untuk melihat perangkat mati, alarm aktif, dan rootCauseGroups (akar masalah vs perangkat anak).`,
    device ? `2. Panggil get_device_details(device: "${device}") untuk melihat lokasi fisik, uplink, port, dan blast radius perangkat tersebut.` : '2. Untuk setiap akar masalah di rootCauseGroups, panggil get_device_details untuk mendapatkan lokasi fisik (gedung, lantai, ruangan, rak) dan uplink-nya.',
    '3. Panggil analyze_impact pada akar masalah untuk memastikan cakupan dampak (jumlah AP, switch, gedung).',
    '4. Bila ada dua titik yang ingin dicek konektivitasnya, panggil trace_path(from, to).',
    '5. Sajikan laporan ringkas: Akar masalah -> Lokasi fisik -> Dampak -> Langkah pengecekan teknisi di lapangan (sertakan appUrls untuk membuka langsung di Digital Twin/Topologi).',
  ].join('\n')
}

export function promptAuditAndFix(building?: string) {
  return [
    `Tugas: Audit dan perbaiki masalah peta jaringan${building ? ` di gedung "${building}"` : ' di seluruh kampus'}.`,
    '',
    'Ikuti langkah ini:',
    `1. Panggil suggest_fixes(${building ? `building: "${building}"` : ''}) untuk melihat ringkasan peringatan (warningSummary), perbaikan otomatis (suggestedOps), dan item manual (manualItems).`,
    '2. Jika ada suggestedOps, uji dengan plan_changes(ops: suggestedOps.map(x => x.op)).',
    '3. Untuk manualItems (mis. outside_room atau duplicate_name), panggil get_floor atau get_device_details agar mendapat konteks lengkap sebelum menyusun op perbaikan tambahan.',
    '4. Tampilkan ringkasan diff & peringatan dari plan_changes ke pengguna. Terapkan dengan apply_changes(planToken) setelah disetujui.',
  ].join('\n')
}

export function promptNetworkDeployment(building: string, requirement: string, level?: string) {
  return [
    `Tugas: Rencanakan pemasangan perangkat dan kabel jaringan di gedung "${building}"${level ? ` lantai ${level}` : ''}: ${requirement}`,
    '',
    'Ikuti langkah ini:',
    `1. Panggil get_topology(building: "${building}") untuk melihat switch/router yang ada, sisa kapasitas port (portsUsed/portsTotal), dan perangkat yang belum tersambung (isolated).`,
    level ? `2. Panggil get_floor(buildingId: "${building}", level: ${/^\d+$/.test(level.trim()) ? Number(level.trim()) : JSON.stringify(level)}, asciiMap: true) untuk melihat ruangan yang tersedia.` : `2. Panggil list_buildings lalu get_floor pada lantai target di gedung "${building}".`,
    '3. Susun rencana di plan_changes: pakai add_device dengan at: { room: "<nama/ID ruangan>" } (kosongkan ip agar IPv4 bebas otomatis) dan add_link ke switch yang masih punya port kosong.',
    '4. Periksa warnings dari plan_changes (waspadai port penuh dan kabel UTP > 90/100 m; bila > 100 m ganti kind menjadi "fiber").',
    '5. Tampilkan ringkasan rencana (perangkat, IP, port switch, panjang kabel) lalu apply_changes(planToken) setelah disetujui.',
  ].join('\n')
}
