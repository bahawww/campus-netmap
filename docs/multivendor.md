# Lapisan adapter multi-vendor

Bahan Bab 3 tugas akhir "Digital Twin untuk Manajemen Jaringan Multi-Vendor Real-Time dengan AI LLM berbasis Web".

Jaringan kampus berisi perangkat dari banyak pembuat. MikroTik bicara lewat REST API, Cisco lewat SNMP dengan MIB khusus Cisco, switch lain hanya punya MIB standar, dan sebagian perangkat sudah dipantau LibreNMS. Digital twin butuh satu bentuk data yang sama untuk semuanya. Lapisan ini menerjemahkan tiap sumber ke satu model ternormalisasi, lalu menyerahkannya ke monitor yang sudah ada.

Kode ada di `server/vendors/`. Tanpa variabel lingkungan baru, lapisan ini mati dan perilaku server sama seperti sebelumnya.

## 1. Arsitektur

```mermaid
flowchart LR
  subgraph Peta["Peta digital twin (Yjs doc)"]
    D[(devices)]
    L[(links)]
  end

  subgraph Hub["VendorHub (server/vendors/hub.ts)"]
    R["resolveVendor()<br/>vendor → model → jenis → bawaan"]
    P["poll paralel per vendor<br/>tiap NETMAP_VENDOR_INTERVAL"]
  end

  subgraph Adapter["Adapter (satu interface VendorAdapter)"]
    G["SNMP generik<br/>IF-MIB, HOST-RESOURCES,<br/>ENTITY, LLDP-MIB"]
    C["Cisco<br/>SNMP + CISCO-PROCESS,<br/>MEMORY-POOL, CDP"]
    M["MikroTik<br/>RouterOS REST API"]
    N["LibreNMS<br/>bungkus server/librenms.ts"]
  end

  subgraph Sumber["Sumber data"]
    S1[Switch / AP / server]
    S2[Cisco IOS / IOS-XE]
    S3[RouterOS v7]
    S4[LibreNMS API v0]
    MK["Mock<br/>data dummy deterministik"]
  end

  D --> R --> P
  L --> P
  P --> G & C & M & N
  G -- UDP 161 --> S1
  C -- UDP 161 --> S2
  M -- HTTPS /rest --> S3
  N -- HTTPS /api/v0 --> S4
  G & C & M & N -. mode mock .-> MK

  P --> SNAP["DeviceSnapshot<br/>(model ternormalisasi)"]
  SNAP --> MON["monitor.ts<br/>status UP/DOWN, RTT,<br/>alarm, riwayat"]
  SNAP --> API["GET /api/vendors<br/>/api/vendors/:id<br/>/api/vendors/topology"]
  MON --> UI[Browser]
  API --> UI
```

Satu putaran poll:

```mermaid
sequenceDiagram
  participant T as Timer (tiap N detik)
  participant H as VendorHub
  participant A as Adapter vendor
  participant P as Perangkat / LibreNMS / mock
  participant M as monitor.ts

  T->>H: pollOnce()
  H->>H: ambil perangkat dari peta, kelompokkan per vendor
  par tiap vendor
    H->>A: poll(targets, now)
    A->>P: SNMP get/walk, REST GET, atau API LibreNMS
    P-->>A: data mentah
    A->>A: normalisasi + hitung laju dari selisih counter
    A-->>H: Map<id, PollResult>
  end
  H->>H: simpan Round terakhir
  H->>M: onRound(round)
  M->>M: ok → UP + RTT, down → hitung gagal, error/unmanaged → tidak dinilai
```

## 2. Model data ternormalisasi

Didefinisikan di `server/vendors/types.ts`. Semua adapter mengembalikan bentuk yang sama.

| Bagian | Isi | Contoh sumber |
|---|---|---|
| `identity` | sysName, pembuat, model, OS, versi, serial, deskripsi, uptime, IP manajemen | sysDescr + ENTITY-MIB, `/rest/system/resource` |
| `interfaces[]` | nama, deskripsi, admin up, oper up, kecepatan (bit/s), laju masuk/keluar (bit/s), error | IF-MIB ifTable + ifXTable, `/rest/interface` |
| `traffic` | jumlah laju semua interface dan berapa interface yang terukur | dihitung dari `interfaces` |
| `resources` | CPU %, memori terpakai, total, % | HOST-RESOURCES-MIB, CISCO-PROCESS-MIB, `/rest/system/resource` |
| `neighbors[]` | protokol (lldp, cdp, mndp, librenms), port lokal, nama, port, IP, platform tetangga | LLDP-MIB, CISCO-CDP-MIB, `/rest/ip/neighbor` |
| `warnings[]` | data yang tidak tersedia di perangkat itu | "HOST-RESOURCES-MIB: tidak tersedia" |

Hasil poll satu perangkat punya empat kemungkinan:

| `kind` | Arti | Efek di monitor |
|---|---|---|
| `ok` | Perangkat menjawab, ada snapshot | UP, RTT dicatat |
| `down` | Perangkat tidak menjawab (timeout, koneksi ditolak) | DOWN setelah 2 kali gagal berturut-turut |
| `error` | Perangkat terjangkau tapi data tidak bisa diambil (HTTP 401, LibreNMS mati) | Tidak dinilai, bukan DOWN |
| `unmanaged` | Tidak punya IP, tidak ada di LibreNMS, atau disabled | Tidak dipantau |

Pembedaan `down` dan `error` penting. Kata sandi router yang salah tidak boleh membuat router tampak mati di peta.

Laju trafik dihitung dari selisih counter oktet dua sampel (`RateTracker` di `util.ts`): `(oktet_baru − oktet_lama) × 8 ÷ selang waktu`. Sampel pertama tidak punya laju. Counter yang turun (perangkat reboot) menghasilkan "tidak diketahui", bukan angka negatif.

## 3. Adapter

### 3.1 SNMP generik (`generic-snmp.ts`)

Hanya MIB standar, jadi jalan di hampir semua perangkat.

| MIB | Objek | Dipakai untuk |
|---|---|---|
| SNMPv2-MIB (RFC 3418) | sysDescr, sysObjectID, sysUpTime, sysName | identitas; nomor enterprise di sysObjectID menentukan pembuat |
| IF-MIB (RFC 2863) | ifDescr, ifName, ifAlias, ifAdminStatus, ifOperStatus, ifSpeed, ifHighSpeed, ifHCIn/OutOctets, ifIn/OutErrors | interface dan trafik (counter 64-bit; Counter32 hanya cadangan dengan peringatan) |
| HOST-RESOURCES-MIB (RFC 2790) | hrProcessorLoad, hrStorageTable tipe hrStorageRam | CPU rata-rata semua core, memori |
| ENTITY-MIB (RFC 6933) | entPhysicalModelName, entPhysicalSerialNum | model dan serial (opsional) |
| LLDP-MIB (IEEE 802.1AB) | lldpLocPortTable, lldpRemTable, lldpRemManAddrTable | neighbor dan IP-nya |

Klien SNMP memakai pustaka `net-snmp` (npm, lisensi MIT), mendukung v1, v2c, dan v3 (authPriv). Pustaka dimuat hanya saat mode live dipakai.

### 3.2 Cisco (`cisco.ts`)

Membaca semua MIB standar di atas, lalu menambah:

| MIB | Objek | Alasan |
|---|---|---|
| CISCO-PROCESS-MIB | cpmCPUTotal1minRev / 5minRev | IOS tidak mengisi HOST-RESOURCES-MIB |
| CISCO-MEMORY-POOL-MIB | ciscoMemoryPoolName, Used, Free | memori pool "Processor" |
| CISCO-CDP-MIB | cdpCacheDeviceId, DevicePort, Platform, Address | neighbor; di banyak jaringan Cisco LLDP mati dan CDP yang aktif |

Keluarga OS (IOS, IOS-XE, IOS-XR, NX-OS) dan versi dibaca dari sysDescr. Link yang terlihat lewat CDP dan LLDP sekaligus disimpan sekali.

**Catatan RESTCONF.** IOS-XE 16.x ke atas punya RESTCONF (RFC 8040) dengan model YANG. Data yang sama tersedia di `/restconf/data/ietf-interfaces:interfaces-state`, `Cisco-IOS-XE-process-cpu-oper:cpu-usage`, `Cisco-IOS-XE-memory-oper:memory-statistics`, dan `Cisco-IOS-XE-cdp-oper:cdp-neighbor-details` (daftar lengkap di komentar `server/vendors/cisco.ts`). Kelebihannya data terstruktur tanpa tabel MIB. Kekurangannya hanya untuk IOS-XE dan butuh akun admin lewat HTTPS. Adapter RESTCONF belum dibuat; rencananya memakai interface `VendorAdapter` yang sama sebagai vendor tambahan.

### 3.3 MikroTik (`mikrotik.ts`)

RouterOS v7 REST API lewat HTTPS dengan Basic auth. Semua nilai dari RouterOS berupa string dan diubah ke angka di adapter.

| Endpoint | Dipakai untuk |
|---|---|
| `GET /rest/system/identity` | nama (wajib; gagal di sini = perangkat down atau error) |
| `GET /rest/system/resource` | CPU, memori, versi, uptime, board |
| `GET /rest/system/routerboard` | model dan serial |
| `GET /rest/interface` | status, rx-byte/tx-byte, error per interface |
| `GET /rest/interface/ethernet` | kecepatan port |
| `GET /rest/ip/neighbor` | neighbor dari MNDP, LLDP, CDP |

Saran di router: buat user khusus grup `read` dan aktifkan `www-ssl` saja.

### 3.4 LibreNMS (`librenms.ts`)

Membungkus `server/librenms.ts` yang sudah ada (fetchLnms dan matchDevices) tanpa mengubahnya. LibreNMS sudah mem-poll banyak vendor lewat SNMP, jadi satu panggilan API cukup untuk semua perangkat. Tambahan opsional: `/api/v0/ports` dengan kolom per port dan `/api/v0/resources/links` untuk neighbor. CPU dan memori tidak diambil (butuh panggilan per perangkat) dan bernilai kosong. Bila LibreNMS tidak terjangkau, semua perangkatnya berstatus `error`, bukan DOWN massal.

## 4. Mode mock

Mode mock membuat demo bisa jalan tanpa perangkat asli. Data dummy dibuat dari peta yang sedang terbuka:

- Tiap perangkat dapat profil vendor yang wajar, misalnya MikroTik CCR2004 untuk router, Cisco C9200L untuk switch, UniFi U6-Pro untuk AP.
- Port dan neighbor mengikuti kabel di peta. Nama port di kedua ujung kabel cocok.
- Trafik mengikuti pola harian (puncak sekitar 13.00 WIB, sepi dini hari). Counter oktet naik terus sehingga laju dihitung dengan cara yang sama seperti perangkat asli.
- Sesekali perangkat "tidak terjangkau" selama 10 menit, supaya alarm dan riwayat bisa didemokan.
- Hasilnya deterministik: waktu dan peta yang sama selalu memberi angka yang sama. Ini membuat pengujian bisa diulang.

Yang penting untuk Bab 3: mock tidak memotong jalur. Data dummy dibentuk sebagai tabel OID SNMP, respons JSON RouterOS, dan respons LibreNMS, lalu diproses oleh adapter yang sama dengan mode live. Jadi demo mock sekaligus menguji kode normalisasi.

## 5. Pengaturan lewat env

Semua dibaca di server. Kredensial tidak pernah dikirim ke browser dan tidak muncul di `/api/vendors`.

| Nama | Isi |
|---|---|
| `NETMAP_VENDOR_MODE` | `off` (bawaan), `mock`, atau `live` |
| `NETMAP_MONITOR_SOURCE` | `vendors` = status UP/DOWN di peta dari lapisan ini. Kosong = monitor memakai LibreNMS, probe, atau ping seperti sebelumnya |
| `NETMAP_VENDOR_MOCK` | Saat `live`: vendor yang tetap mock, misalnya `cisco,librenms` atau `all` |
| `NETMAP_VENDOR_BY_TYPE` | Vendor per jenis perangkat, misalnya `router=mikrotik,switch=cisco,ap=generic`. Bawaan mode mock persis contoh ini |
| `NETMAP_VENDOR_DEFAULT` | Vendor bila tidak ada petunjuk lain (bawaan `generic`) |
| `NETMAP_VENDOR_INTERVAL` | Detik antar poll (bawaan 60, minimal 10) |
| `NETMAP_SNMP_VERSION` | `1`, `2c` (bawaan), atau `3` |
| `NETMAP_SNMP_COMMUNITY` | Community v1/v2c (bawaan `public`) |
| `NETMAP_SNMP_USER`, `NETMAP_SNMP_AUTH_KEY`, `NETMAP_SNMP_PRIV_KEY` | SNMPv3. Level keamanan mengikuti kunci yang diisi |
| `NETMAP_SNMP_AUTH_PROTOCOL`, `NETMAP_SNMP_PRIV_PROTOCOL` | Bawaan `sha` dan `aes` (pilihan: md5, sha, sha224 sampai sha512; des, aes, aes256b, aes256r) |
| `NETMAP_SNMP_PORT`, `NETMAP_SNMP_TIMEOUT_MS`, `NETMAP_SNMP_RETRIES` | Bawaan 161, 3000, 1 |
| `NETMAP_MIKROTIK_USER`, `NETMAP_MIKROTIK_PASS` | Akun REST RouterOS |
| `NETMAP_MIKROTIK_SCHEME`, `NETMAP_MIKROTIK_PORT`, `NETMAP_MIKROTIK_TIMEOUT_MS` | Bawaan `https`, port bawaan skema, 5000 |
| `NETMAP_LIBRENMS_URL`, `NETMAP_LIBRENMS_TOKEN` | Dipakai ulang dari mode LibreNMS yang sudah ada |

Urutan penentuan vendor satu perangkat:

1. Properti `vendor` di perangkat pada peta (`generic`, `mikrotik`, `cisco`, `librenms`).
2. Tebakan dari kolom `model` (misalnya "CCR2004" → mikrotik, "Catalyst" → cisco).
3. `NETMAP_VENDOR_BY_TYPE` berdasarkan jenis perangkat.
4. `NETMAP_VENDOR_DEFAULT`.

Contoh demo tanpa perangkat:

```bash
NETMAP_VENDOR_MODE=mock NETMAP_MONITOR_SOURCE=vendors npm run dev
```

Contoh campuran: MikroTik asli, sisanya mock:

```bash
NETMAP_VENDOR_MODE=live NETMAP_VENDOR_MOCK=generic,cisco,librenms \
NETMAP_MIKROTIK_USER=netmap-ro NETMAP_MIKROTIK_PASS=... \
NETMAP_MONITOR_SOURCE=vendors npm run dev
```

## 6. API

Semua butuh login, sama seperti `/api` lainnya.

| Endpoint | Isi |
|---|---|
| `GET /api/vendors` | Ringkasan: mode, interval, jumlah per vendor, status tiap perangkat (identitas, trafik total, CPU/memori, jumlah interface dan neighbor, peringatan), IP ganda di peta |
| `GET /api/vendors/:id` | Snapshot lengkap satu perangkat (semua interface dan neighbor) |
| `GET /api/vendors/topology` | Perbandingan kabel di peta dengan neighbor hasil discovery |

## 7. Validasi topologi

`compareTopology()` di `hub.ts` membandingkan model (kabel di peta) dengan kenyataan (neighbor LLDP/CDP/MNDP):

- `confirmed`: kabel di peta yang terlihat sebagai neighbor.
- `missingInNetwork`: kabel di peta yang tidak terlihat, padahal kedua ujungnya berhasil dipoll.
- `notOnMap`: neighbor yang tidak punya kabel di peta.

Neighbor dicocokkan ke perangkat peta lewat IP bila unik, lalu irisan IP dan nama bila IP dipakai lebih dari satu perangkat, lalu nama. Ini dasar untuk mengukur seberapa sinkron digital twin dengan jaringan aslinya. Pada data contoh di `public/data`, mode mock memberi 29 dari 29 kabel terkonfirmasi.

Data contoh saat ini punya IP ganda (10.0.1.10 dipakai SW-1, SW-2, SW-3; 10.0.2.10 dipakai RT-2 dan RT-3). Di mode live, poll ke IP itu hanya dijawab satu perangkat fisik. `/api/vendors` mendaftarnya di `duplicateIps` supaya bisa dirapikan.

## 8. Integrasi dengan monitor

`server/monitor.ts` mendapat sumber keempat, `vendors`, yang hanya aktif bila diminta lewat `NETMAP_MONITOR_SOURCE=vendors`. Urutan lama (LibreNMS, probe, ping) tidak berubah. Saat aktif:

- Tiap putaran poll, hasil `ok` dan `down` diteruskan ke fungsi yang sama dengan mode lain, jadi alarm, Telegram, riwayat RTT, dan putar ulang peta ikut jalan.
- `/api/status` memberi `source: "vendors"`.
- Bila poll berhenti lebih dari 3,5 kali interval, status menjadi tidak diketahui, sama seperti mode LibreNMS.

## 9. Pengujian

| File | Isi |
|---|---|
| `tests/vendors.genericSnmp.test.ts` | Fixture snmpwalk switch HPE: identitas, interface, laju dari counter 64-bit, cadangan Counter32, CPU/RAM, LLDP, timeout |
| `tests/vendors.cisco.test.ts` | Fixture Catalyst IOS-XE: versi, CPU/memori dari MIB Cisco, CDP, penggabungan CDP+LLDP |
| `tests/vendors.mikrotik.test.ts` | Fixture REST RouterOS: normalisasi, laju, 401 vs tidak terjangkau, format uptime |
| `tests/vendors.librenms.test.ts` | Tiruan API LibreNMS dari fixture: up, down, disabled, tidak cocok, LibreNMS mati |
| `tests/vendors.mock.test.ts` | Env, penentuan vendor, determinisme mock, poll semua vendor, perbandingan topologi |
| `tests/vendors.server.test.ts` | Server utuh dengan `NETMAP_MONITOR_SOURCE=vendors`: login, `/api/status`, `/api/vendors`, tanpa kebocoran kredensial |

Fixture ada di `tests/fixtures/vendors/`.

## 10. Batasan saat ini

- Belum diuji ke perangkat asli. Fixture dibuat mengikuti struktur MIB dan dokumentasi RouterOS, bukan rekaman dari jaringan kampus.
- Adapter Cisco RESTCONF baru berupa catatan.
- Adapter LibreNMS tidak mengambil CPU dan memori.
- Belum ada tampilan di browser untuk data vendor (sengaja, `src/components` sedang dirombak di cabang lain). Data sudah tersedia lewat `/api/vendors`.
- SNMP walk tabel besar (switch ratusan port) belum dioptimalkan dengan bulk per kolom.
