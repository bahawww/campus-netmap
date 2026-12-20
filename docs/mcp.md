# MCP: agen AI membaca dan menyunting peta

Campus NetMap punya server MCP (Model Context Protocol) di `/mcp`. Agen AI, misalnya Claude, bisa membaca peta dan menyuntingnya dengan aman. Setiap suntingan melewati dua tahap: rencana (dry run), lalu terapkan.

- Transport: Streamable HTTP, mode stateless. Server menjawab dengan JSON, tanpa sesi dan tanpa stream SSE. Hanya `POST /mcp`.
- SDK: `@modelcontextprotocol/sdk` 1.32.x (paket v1). Kode: `server/mcp.ts` (plugin, tool, resource, prompt), `server/mcpMap.ts` (logika peta & edit), `server/mcpTopo.ts` (topologi, live status, impact, saran perbaikan), `server/mcpGuide.ts` (panduan, cookbook, prompt), `server/tokens.ts` (token).
- Auth: token akses pribadi di header `Authorization: Bearer <TOKEN>`. Cookie sesi tidak dipakai di `/mcp`.

## Token akses

1. Masuk ke Campus NetMap, buka **Akun saya**.
2. Di baris **Token akses agen**, isi nama token (misalnya `Claude di laptop`), pilih masa berlaku, lalu klik **Buat token**.
3. Salin token. Token hanya tampil satu kali. Server hanya menyimpan hash SHA-256-nya.
4. Untuk mencabut, klik **Cabut**, lalu **Yakin cabut?**. Token langsung ditolak.

Aturan hak akses:

| Pemilik token | Token biasa | Token "baca saja" |
|---|---|---|
| viewer | baca | baca |
| editor | baca + tulis | baca |
| admin | baca + tulis | baca |

- Hak token mengikuti peran pemilik saat token dipakai. Kalau admin menurunkan peran Anda ke viewer, token Anda langsung hanya bisa membaca.
- Akun nonaktif atau dihapus: semua tokennya mati.
- Maksimal 10 token aktif per pengguna. Masa berlaku 30 hari, 90 hari, 1 tahun, atau tanpa batas.
- Ganti kata sandi **tidak** mencabut token. Cabut token secara manual bila perlu.
- 20 token salah dari satu IP dalam 10 menit: IP itu ditolak (429) selama 10 menit.
- Pembuatan dan pencabutan token tercatat di audit (`token.buat`, `token.cabut`).

## Menghubungkan Claude

Ganti `<host>` dengan alamat server Campus NetMap Anda. Ganti `<TOKEN>` dengan token dari Akun saya. Jangan simpan token di repo.

Claude Code, lewat perintah:

```bash
claude mcp add --transport http netmap https://<host>/mcp \
  --header "Authorization: Bearer <TOKEN>"
```

Claude Code, lewat `.mcp.json` di proyek. Token dibaca dari variabel lingkungan `NETMAP_TOKEN`, jadi berkas ini aman di-commit:

```json
{
  "mcpServers": {
    "netmap": {
      "type": "http",
      "url": "https://<host>/mcp",
      "headers": { "Authorization": "Bearer ${NETMAP_TOKEN}" }
    }
  }
}
```

```bash
export NETMAP_TOKEN='<TOKEN>'
claude
```

Klien MCP lain bisa dipakai bila klien itu mendukung Streamable HTTP dan header `Authorization` sendiri. Server ini belum mendukung OAuth.

Saat dev (`npm run dev`), alamatnya `http://localhost:5173/mcp`.

## Sistem koordinat dan satuan

- Koordinat: GeoJSON WGS84 (EPSG:4326), urutan `[bujur, lintang]`, derajat desimal. Angka dibulatkan ke 8 desimal (sekitar 1 mm).
- Meter lokal (`localM`): per gedung. Titik asal = sudut barat daya kotak batas denah gedung. `x` = meter ke timur, `y` = meter ke utara. Rumusnya sama dengan editor (`src/geo.ts`): 110574 m per derajat lintang, 111320 × cos(lintang) m per derajat bujur.
- Panjang dalam meter, luas dalam m², lebar pintu dalam meter.
- Lantai: `level` bilangan bulat 0..n-1 dari bawah. Nama lantai ada di `floorName` dan `floors[].name`. Tool menerima level atau nama lantai.
- `get_floor` selalu mengembalikan blok `coords` yang menjelaskan semua ini, jadi agen tidak perlu menebak satuan.

## Resources & Prompts (untuk onboarding instan & model AI ringan)

Server MCP mendaftarkan resource dan prompt bawaan agar agen (termasuk model ringan/non-frontier) langsung paham sistem tanpa trial-and-error:

- **Resources**:
  - `netmap://guide`: manual arsitektur, koordinat `localM`, peta tool, dan aturan keselamatan.
  - `netmap://cookbook`: resep JSON siap pakai (`add_room` dengan `rectM`, `add_door`, `add_stair`, `add_device`, `add_link`, diagnosis gangguan, perbaikan otomatis).
  - `netmap://campus/summary`: snapshot JSON live seluruh kampus.
- **Prompts**:
  - `design_floor_layout` (`building`, `level`, `goal`): alur terpandu menggambar tata letak lantai.
  - `troubleshoot_outage` (`building?`, `device?`): alur diagnosis akar masalah & dampak gangguan.
  - `audit_and_fix_map` (`building?`): alur pemeriksaan & perbaikan otomatis peta.
  - `plan_network_deployment` (`building`, `requirement`, `level?`): alur pemasangan switch/AP, cek kapasitas port & batas UTP 100 m.

## Tool baca

| Tool | Input | Isi jawaban |
|---|---|---|
| `get_campus_overview` | (tidak ada) | Ringkasan satu panggilan seluruh kampus: jumlah gedung/lantai/ruangan/perangkat/kabel, status live online/mati, alarm akar masalah, kesehatan peta, daftar gedung, dan hak akses token. |
| `list_buildings` | (tidak ada) | Semua gedung: id, nama, titik tengah, kotak batas, ukuran (m), titik asal `localM`, daftar lantai dengan jumlah ruangan, perangkat, dan pintu. |
| `get_floor` | `buildingId` (ID atau nama), `level` (angka atau nama lantai), opsional `asciiMap: true` | `coords`, `floorSizeM`, `summary`, denah lantai, bbox, ruangan (`boundsM {x,y,widthM,depthM}`, poligon `[bujur, lintang]` dan meter, luas, `insidePoint`, dan `shape` untuk tangga), perangkat (titik, `roomId`), pintu, kabel yang menyentuh lantai, dan opsional `asciiMap` (sketsa 2D 36×14). |
| `find_devices` | `query`, opsional `building`, `type`, `limit` | Perangkat yang cocok dengan ID, nama, IP, MAC, model, atau nama ruangan. Cocok persis diurutkan dulu. |
| `get_device_details` | `device` (ID, nama, atau IP) | Inspeksi satu panggilan lengkap satu perangkat: lokasi fisik, status live & RTT & alarm aktif, port terpakai/kapasitas, PoE, RF WiFi, semua kabel, jalur uplink terdekat ke router inti, blast radius jika mati, dan `appUrls` ke Digital Twin/Topologi. |
| `get_links` | `deviceId` (ID, nama, atau IP) | Kabel perangkat: lawan sambungan, port kedua sisi, jenis, `lengthM` (jalur mendatar di peta, m) dan `cableM` (panjang kabel seperti editor: ditambah naik/turun lantai; antar gedung turun ke lantai dasar di kedua ujung). |
| `get_topology` | opsional `building`, `includeEdges` | Graf topologi kampus atau satu gedung: router inti (`roots`), backbone antar gedung/fiber, perangkat terisolasi tanpa kabel (`isolated`), daftar simpul dengan derajat, port terpakai, tetangga, dan status live. |
| `trace_path` | `from`, `to` (ID, nama, atau IP) | Jalur kabel terpendek (terboboti `cableM`) antar dua perangkat: daftar hop, jenis kabel, port, status live tiap hop, peringatan bila ada simpul mati di tengah jalur, atau saran switch terdekat bila terputus. |
| `analyze_impact` | `devices[]` dan/atau `links[]` | Simulasi blast radius (graf `server/graph.ts`): apakah single point of failure, jumlah dan daftar perangkat/AP/switch/gedung yang kehilangan koneksi ke router inti. |
| `get_live_status` | opsional `building`, `status` (`all`/`down`/`up`), `includeAlarms` | Status live perangkat, RTT, alarm aktif, dan `rootCauseGroups` (memisahkan penyebab utama dari perangkat anak yang ikut mati). |
| `validate_map` | opsional `building` (ID atau nama gedung) | Error validator server untuk seluruh peta, ditambah peringatan: perangkat di luar ruangan, nama ruangan perangkat tidak cocok, IP ganda, nama ganda, IP bukan IPv4, MAC salah, port terpakai lebih dari jumlah port, kabel UTP lebih dari 90 m atau 100 m (pakai `cableM`), dan ukuran anak tangga. |
| `suggest_fixes` | opsional `building` | Mengubah peringatan `validate_map` menjadi daftar `suggestedOps` siap pakai untuk `plan_changes` (`room_mismatch`, `duplicate_ip`, `invalid_ip`, UTP > 100 m -> fiber) ditambah panduan item manual. |
| `list_versions` | opsional `limit` (default 20) | Daftar snapshot versi peta tersimpan, termasuk backup otomatis `Sebelum edit AI: …`. |

## Tool tulis: plan, lalu apply

### `plan_changes(ops[])`

Dry run. Op dijalankan berurutan pada salinan peta. Op berikutnya melihat hasil op sebelumnya, jadi Anda bisa menambah perangkat lalu langsung memasang kabelnya. Dokumen asli tidak berubah sama sekali.

Hasil bila valid: `planToken` (berlaku 10 menit), `summary`, `diff` (tambah / ubah per field / hapus), dan `warnings`. Hasil bila tidak valid: `isError`, `errors` per op (dengan `candidates` bila nama ambigu atau tidak ditemukan), tanpa token.

Aturan:

- Maksimal 200 op per rencana.
- Nama di-resolve ke ID. Urutan cocok: ID, lalu nama (tanpa beda huruf besar/kecil), lalu IP untuk perangkat, atau kode untuk ruangan. Kalau lebih dari satu cocok, op ditolak dan semua kandidat dikembalikan. Pakai ID dari daftar itu.
- Perangkat wajib di dalam poligon ruangan berjenis `room` atau `corridor` (point-in-polygon, tepi ruangan dihitung di dalam). Tangga dan void ditolak.
- Kabel hanya antar perangkat yang ada, dan tidak ke perangkat itu sendiri.
- Nama perangkat harus unik. IP harus unik dan berupa IPv4 (`10.0.1.20`); IP lain ditolak, sama dengan tab Cek di editor. MAC yang formatnya salah hanya diperingatkan.
- `plan_changes` juga memperingatkan perangkat dan kabel yang disentuh rencana: port terpakai lebih dari jumlah `ports` (kabel wireless tidak dihitung, label port sama = satu port) dan kabel UTP lebih dari 90 m atau 100 m. Memindah perangkat ikut memeriksa kabelnya. Peringatan tidak menahan apply.
- IP kosong diisi otomatis seperti di editor (`10.0.<lantai+1>.10` dan seterusnya).
- Semua hasil akhir juga diperiksa dengan `checkEntity` dari validator server.
- Peran viewer dan token baca saja ditolak.

Jenis op:

| op | Field | Catatan |
|---|---|---|
| `add_device` | `name`, `type` (router/switch/ap/server), `building`, `level`, `at`, opsional `ip`, `model`, `mac`, `status`, `notes`, `ports`, `poeBudgetW`, `poeDrawW`, `txPower`, `band`, `channel` | ID dibuat server dengan pola editor (`AP-<n>-…`). |
| `move_device` | `device`, `at`, opsional `building`, `level` | Nama ruangan perangkat ikut diperbarui. |
| `update_device` | `device`, `set` (field yang sama dengan add, plus `type`) | |
| `delete_device` | `device`, opsional `withLinks: true` | Perangkat berkabel ditolak tanpa `withLinks`. |
| `add_link` | `a`, `b`, `kind` (utp/fiber/wireless), opsional `portA`, `portB`, `label`, `route` (`straight`/`orth`) | Kabel ganda antar pasangan yang sama = peringatan. |
| `update_link` | `link` (ID) atau `a` + `b`, `set` (`kind`, `portA`, `portB`, `label`, `route`) | Ubah jenis kabel (mis. UTP ke fiber), port, label, atau gaya rute. |
| `delete_link` | `link` (ID), atau `a` + `b` | |
| `add_room` | `building`, `level`, `name`, salah satu: `rectM` (`{x,y,widthM,depthM}`, paling mudah), `polygonM` (meter lokal), atau `polygon` (`[bujur, lintang]`); opsional `kind` (room/corridor/void), `code`, `use`, `wallMat`, `walls3d` | Ring terbuka dan sederhana. Seluruh poligon harus di dalam denah lantai/gedung. Titik menempel tepi (< 2 cm) dirapatkan ke tepi. Luas minimal 0,5 m². Tangga pakai `add_stair`. |
| `update_room` | `room`, `set` (`name`, `code`, `use`, `capacity`, `kind` room/corridor, `wallMat`, `walls3d`, `rectM`/`polygonM`/`polygon`), opsional `building`, `level` | Dapat mengubah metadata, nama (ikut memperbarui perangkat di dalamnya), bahan dinding 3D, maupun ukuran/bentuk ruangan. |
| `delete_room` | `room`, opsional `building`, `level`, `withDevices: true` | Ruangan berisi perangkat ditolak tanpa `withDevices` (perangkat dan kabelnya ikut dihapus). Pintu ruangan ikut dihapus. Tangga: semua salinannya dihapus. |
| `add_door` | `building`, `level`, `room`, opsional `wall` (`n`/`s`/`e`/`w`), `offsetFrac` (0,1..0,9, bawaan 0,5), `widthM` (0,4..4, bawaan 0,9), `open` | Memasang pintu menempel rapi pada tembok ruangan. Tanpa `wall`, otomatis memilih sisi yang menghadap koridor terdekat atau tengah gedung. |
| `delete_door` | `door` (ID pintu) | Hapus pintu berdasarkan ID dari `get_floor.doors`. |
| `add_stair` | `building`, `fromLevel`, `toLevel`, dan salah satu: `rectM`, `polygonM`, `polygon`, atau `atM` (`[x, y]` meter lokal) dengan opsional `dir` (`n`/`s`/`e`/`w`); opsional `name`, `shape` (`auto`/`straight`/`landing`/`u`) | Satu salinan per lantai dari `fromLevel` sampai `toLevel`, berbagi satu ID tangga (`s-…`). |
| `move_stair` | `stair` (ID ruangan tangga), `rectM`/`polygonM`/`polygon`, opsional `building`, `level` | Menggeser jejak tangga di semua lantainya sekaligus. |
| `add_building` | `name`, `outline` (`[bujur, lintang]`, ring terbuka) atau `rect` (`center`, `widthM`, `depthM`, opsional `rotationDeg`), `floors` (jumlah atau daftar nama), opsional `floorHeightM`, `color` | Nama gedung unik. Denah tidak boleh menimpa gedung lain. Op berikutnya dalam rencana yang sama boleh langsung memakai nama gedung baru. |
| `add_floor` | `building`, opsional `name`, `heightM` | Lantai baru di atas lantai teratas. |
| `delete_floor` | `building`, `level`, opsional `withContents: true` | Hapus satu lantai (minimal tersisa 1 lantai); lantai di atasnya otomatis turun level agar tetap `0..n-1`. |
| `delete_building` | `building`, opsional `withContents: true` | Gedung berisi ditolak tanpa `withContents` (ruangan, perangkat, kabel, pintu, pin, dan tampilan tersimpan ikut dihapus). |
| `rename` | `kind` (device/room/building), `ref`, `name`, opsional `building`, `level` | Rename ruangan juga memperbarui nama ruangan di perangkat yang ada di dalamnya. |

Field `at` (posisi perangkat):

- `{ "room": "<ID/kode/nama>" }`: perangkat ditaruh di tengah ruangan, atau di titik kosong terjauh dari perangkat lain di ruangan itu (tidak menumpuk).
- `{ "lngLat": [bujur, lintang] }` atau `{ "localM": [x, y] }`: titik eksplisit. Ruangan dicari dari titik.
- `{ "room": "...", "localM": [x, y] }`: titik eksplisit, dan titik itu wajib di dalam ruangan yang disebut.

### `apply_changes(planToken)`

1. Cek token: milik pengguna yang sama, belum kedaluwarsa.
2. Cek konflik: setiap entitas yang disentuh harus masih sama seperti saat rencana dibuat. Kalau ada yang berubah, apply ditolak (buat rencana baru).
3. Validasi ulang terhadap isi peta sekarang.
4. `saveVersion("Sebelum edit AI: …")`. Versi ini bisa dikembalikan dari menu Versi.
5. Satu `doc.transact` dengan origin yang membawa pengguna pemilik token. Validator server memeriksa transaksi ini seperti suntingan editor biasa. Satu entri log peta ditambahkan (`Agen MCP: …`).
6. Audit `peta.edit.ai` dengan ringkasan, ID versi, jumlah op, dan jumlah entitas.
7. Editor yang sedang online menerima perubahan langsung lewat Yjs.

Idempotensi: `server/idem.ts`, kuncinya token rencana. Panggilan ulang dengan token yang sama dalam 10 menit mengembalikan hasil yang sama (`replayed: true`) tanpa menulis lagi dan tanpa versi baru.

Rencana disimpan di memori server. Restart server menghapus rencana yang belum diterapkan.

Dua rencana yang dibuat bersamaan bisa sama-sama lolos dry run. Saat apply, nama perangkat, IP, dan nama gedung diperiksa lagi terhadap isi peta sekarang, jadi rencana kedua yang membuat duplikat ditolak.

## Contoh alur

Tugas: "Pasang AP baru di LB.03 gedung LTB dan sambungkan ke Switch 1."

1. Agen membaca lantai:

```json
{ "name": "get_floor", "arguments": { "buildingId": "LTB", "level": 0 } }
```

2. Agen membuat rencana:

```json
{
  "name": "plan_changes",
  "arguments": {
    "ops": [
      { "op": "add_device", "name": "AP LB.03", "type": "ap", "building": "LTB", "level": 0,
        "at": { "room": "LB.03" }, "model": "U6-Lite" },
      { "op": "add_link", "a": "AP LB.03", "b": "Switch 1", "kind": "utp", "portB": "ge-0/0/12" }
    ]
  }
}
```

Jawaban (dipendekkan):

```json
{
  "ok": true,
  "planToken": "plan_<acak>",
  "expiresInSec": 600,
  "summary": "tambah perangkat 1, tambah kabel 1",
  "diff": [
    { "action": "tambah", "kind": "devices", "id": "AP-<n>-<acak>", "name": "AP LB.03", "value": { "...": "..." } },
    { "action": "tambah", "kind": "links", "id": "l-<acak>", "name": "AP-<n>-<acak> ↔ SW-1", "value": { "...": "..." } }
  ],
  "warnings": []
}
```

3. Agen menunjukkan diff ke pengguna. Setelah pengguna setuju, agen menerapkan:

```json
{ "name": "apply_changes", "arguments": { "planToken": "plan_<acak>" } }
```

```json
{ "ok": true, "versionId": "<id versi>", "summary": "tambah perangkat 1, tambah kabel 1", "applied": 2, "changes": [ "..." ] }
```

Contoh penolakan (titik di luar ruangan):

```json
{
  "error": "Rencana ditolak: 1 error",
  "errors": [
    { "index": 0, "op": "add_device",
      "error": "Titik [...] (localM [-20,-20]) tidak berada di dalam ruangan mana pun di lantai ini",
      "candidates": [ { "id": "r-…", "name": "LB.03", "detail": "4.2 m dari titik" } ] }
  ]
}
```

## Uji

- `tests/mcp.test.ts`: server nyata + klien MCP resmi + klien Yjs editor. Menguji dry run tanpa perubahan, token viewer dan baca saja ditolak, op invalid ditolak, apply membuat versi dan audit, editor online menerima perubahan, konflik, replay idempoten, dan token dicabut.
- `tests/agentTokens.test.tsx`: UI token di Akun saya.
- `tests/mcpDeviceChecks.test.ts`: IP IPv4, MAC, port penuh, panjang kabel UTP antar lantai, dan uji acak 40 peta (dengan basement) yang memastikan `validate_map` menandai port dan kabel yang sama persis dengan tab Cek editor.
- `tests/mcpOps.test.ts`: op gedung, lantai, tangga, hapus/ubah ruangan, geometri (denah cekung, poligon bersilang, tepi gedung), perangkat tidak menumpuk, nama/IP unik saat apply.

### Cek langsung ke server: `scripts/mcp-live-check.mjs`

```bash
NETMAP_URL=https://alamat-server NETMAP_TOKEN=nmt_… node scripts/mcp-live-check.mjs
```

Script ini membangun kampus demo lewat MCP (gedung `Demo Data Center`, `Demo Gedung Riset` 3 lantai, `Demo Perpustakaan` 2 lantai, lengkap dengan ruangan, tangga, perangkat, dan kabel uplink) di sebelah timur gedung yang sudah ada, lalu membaca balik dan menjalankan `validate_map` untuk tiap gedung demo (supaya peringatan demo tidak tersembunyi di daftar seluruh peta yang dipotong 200). Script idempoten: yang sudah ada tidak dibuat lagi, jadi run kedua tidak mengubah apa pun. Tangga demo yang bentuk atau jejaknya beda dari spesifikasi script (misalnya dari versi script lama) dihapus lalu dibuat ulang. Token butuh peran editor atau admin dan tidak pernah dicetak. Exit 0 kalau lulus, 1 kalau ada cek yang gagal. Untuk membuang kampus demo, pakai `delete_building` dengan `withContents: true` atau kembalikan versi "Sebelum edit AI" dari menu Versi.
