// Kontrol yang menutup dirinya sendiri dilepas dari DOM dan fokus jatuh ke <body>. refocus() memindahkan fokus ke pemicu
// pertama yang terlihat (selector berurutan) setelah render, menunggu sampai 3 detik untuk bagian yang dimuat lambat (editor lazy).
// Tidak merebut fokus bila pengguna sudah memfokus elemen lain.
// Kontrol pemanggil boleh tetap memegang fokus selama animasi keluar; yang dihormati hanya fokus yang pindah sesudah panggilan.
export function refocus(...selectors: string[]) {
  const t0 = performance.now()
  const start = document.activeElement
  const tick = () => {
    const cur = document.activeElement
    if (cur && cur !== document.body && cur !== start && cur.isConnected) return
    for (const sel of selectors) {
      const el = [...document.querySelectorAll<HTMLElement>(sel)].find((e) => e.getClientRects().length > 0 && !e.closest('[inert]'))
      // focus() bisa gagal diam-diam selama satu frame (subtree baru dirender ulang): coba lagi frame berikutnya
      if (el) { el.focus(); if (document.activeElement === el) return; break }
    }
    if (performance.now() - t0 < 3000) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

// Pemicu bersama di halaman digital twin (atribut data-twin)
export const TWIN_FOCUS = {
  panelOpen: '[data-twin="panel-open"] button',
  panelClose: '[data-twin="panel-close"] button',
  replay: '[data-twin="replay"] button',
  sim: '[data-twin="sim"] button',
  more: '[data-twin="more"]',
  edit: '[data-twin="edit"] button',
  search: 'input[name="query"]',
  row: (id: string) => `[data-dev-row="${CSS.escape(id)}"]`,
} as const
