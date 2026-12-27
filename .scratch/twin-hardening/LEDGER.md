# Ledger (satu baris per butir)
| Butir | Worker | PR | Head SHA | Verdict reviewer | Merged | Alpha |
|---|---|---|---|---|---|---|
| F0 | agy Nadhif | - | - | selesai, hasil di F0-result.md | - | - |
| A5 | Haiku | #52 | da693e1 | APPROVE (Nadhif) | ya | belum |
| K7 fix | agy Bahar | #55 | 37f53df | APPROVE (Haiku) | ya | belum |
| B5 | Haiku | #51 | c6740f4 | APPROVE (Nadhif) | ya | belum |
| A1a | agy Bahar | #53 | cc9792a | APPROVE (Haiku) + paritas e2e 7/7 identik dengan beta | ya | belum |
| A6 | agy Bahar | #54 | 690ee47 | (review jalan) | | |
| A1b | agy Bahar | #58 | dc732d1 | CHANGES (blocker toLngLat3d) lalu diperbaiki, diff fix dibaca sendiri, CI hijau | ya | belum |
| A3 | Haiku | #60 | d863cc7 | APPROVE, merged beta | | M2 manual |
| A2 | Haiku | #56 | 5dc168f | diff dibaca sendiri (2 baris) + CI hijau | ya | belum |
| A4a | agy Nadhif | #59 | 546027c | CHANGES->fix halfwayAlong (dibaca sendiri), CI hijau, merged beta | | |
| A4b | Haiku | #61 | 0e6fca2 | agy Bahar CHANGES (ids kosong) -> fix dibaca sendiri, CI hijau, merged beta | ya | M1 manual |

## Tindak lanjut
- #55 F2 (peninjau): undo kedua bisa membalik AP-A0 ke AP-1 dalam satu klik bila item SW ditolak; F1: undo ganda setelah menang konflik tidak mengembalikan SW. Catat di invarian 39 (PR docs kecil di akhir).
- #53 low: gerbang `toLngLat3d` di `mapPick.ts:197` (selesaikan di A1b).
- Edit pihak lain menimpa (F4 pra-ada): tidak dikerjakan.

## Deploy alpha :5175 (2026-12-03)
beta dc603d3 (#50-#62) -> image campus-netmap:alpha-v4-dc603d3. Rollback: tag campus-netmap:alpha-prev-20261203-0446. DB backup: /data/backup/pre-dc603d3-20261203.db (alpha data dir). healthz 200, healthy. e2e per PR 7/7. ui-gate browser/axe TIDAK dijalankan (butuh kredensial; alpha 401). beta :5174 dan prod :5173 tidak disentuh.
Merged: #62 K3 (ruler 3D) f3c41bb. Manual user: M1 (pick 3D), M2 (sentuh), M3 (pin/ruler 3D), G1/G2 (GPU).

ui-gate browser+axe (2026-12-03): instance sekali pakai :5178 (salinan backup alpha, user sekali pakai) image alpha-v4-dc603d3: axe serious/critical 0 (baseline 6), masalah halaman 0, warna mentah 0. rc=3 hanya karena statis dilewati (CI sudah hijau). Container/data/cred dihapus.
K6: DITUTUP (kabel 4.2% draw call). B2/B4: lihat PLAN, tidak ada default reversibel -> skipped: butuh keputusan pemilik. K8/B1: PR tanpa merge (worker).

K8/B1: PR #63 16bf88e dibuka, TIDAK di-merge (tunggu G1 FPS GPU asli). draw call 3D p50 628->559 (-11%), overview 837->656 (-22%), 2D tetap 108. Screenshot /tmp/k8-shots/.
