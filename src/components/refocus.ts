// Kontrol yang menutup dirinya sendiri dilepas dari DOM dan fokus jatuh ke <body>. refocus() memindahkan fokus ke pemicu
// pertama yang terlihat (selector berurutan) setelah render, menunggu sampai ~30 frame untuk bagian yang dimuat lambat.
// Tidak merebut fokus bila pengguna sudah memfokus elemen lain.
export function refocus(...selectors: string[]) {
  let n = 0
  const tick = () => {
    const cur = document.activeElement
    if (cur && cur !== document.body && cur.isConnected) return
    for (const sel of selectors) {
      const el = [...document.querySelectorAll<HTMLElement>(sel)].find((e) => e.getClientRects().length > 0 && !e.closest('[inert]'))
      if (el) { el.focus(); return }
    }
    if (++n < 30) requestAnimationFrame(tick)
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
