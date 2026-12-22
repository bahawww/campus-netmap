# Keputusan K1-K9 (diambil malam 2026-12-03 atas arahan user: jangan bertanya, pakai rekomendasi advisor)
- K1: hover kabel 2D mode edit pakai kursor `pointer`, masuk A1b. Seret belokan kabel 3D tidak dikerjakan.
- K2: ukuran model perangkat 3D tetap. Tinjau ulang setelah M2.
- K3: `ruler` editor dihubungkan ke penggaris twin (PR kecil setelah A2). Alat poligon tetap 2D.
- K4: penanda masalah selalu tampil saat mengedit, `err` dan `warn` (warn lebih kecil), hanya 2D.
- K5: tanpa kait tes `window.__netmapTest` dulu.
- K6: bila F0 menunjukkan mesh kabel mayoritas draw call 3D, gabung semua kabel jadi satu mesh sebagai PR sendiri setelah B5 merge. Warna, lebar, denyut jejak, section clip, dan pick per kabel harus utuh. Bukti: F0 sebelum dan sesudah.
- K7: bila A5 menunjukkan undo menimpa edit klien lain, satu PR: batasi tumpukan undo 200 dan kosongkan setelah pemulihan versi. Tanpa perubahan skema.
- K8/B1: terblokir (perubahan tampilan, butuh G1 di GPU asli). Paling jauh buka PR bersama screenshot, JANGAN merge.
- K9: dibiarkan.

# Aturan malam ini
- Merge ke `beta` boleh bila gerbang PR lulus (revert menjamin keamanan).
- Deploy hanya alpha :5175 (tag image + backup DB). Beta :5174 TIDAK di-deploy (data kolaborasi hidup). Prod tidak disentuh.
- Butir serial di `MapView.tsx`/`twin3dEdit.ts`: A1b, A3, A2, A4 menunggu A1a merge, tiap cabang baru dari `beta`.

# Pembaruan setelah F0
- K6: tidak dikerjakan. Kabel hanya 4,2% draw call 3D (26 dari 625) pada data beta.
- K8/B1: peta dasar ~93% draw call 3D (SwiftShader). Tetap terblokir untuk merge (perubahan tampilan, butuh G1 GPU asli), tapi boleh dibuat PR dengan screenshot terang+gelap, opsi (b) sembunyikan layer detail hanya di 3D.
