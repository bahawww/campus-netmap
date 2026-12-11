import { Crosshair, Keyboard, Lock } from '../icons'
import { StatusToggle } from './editor/kit'
import { useSync } from '../collab'
import { useEditor, usePointer } from '../editorStore'
import { useDataStore } from '../dataStore'
import { bbox, mPerDeg, type Pt } from '../geo'
import { cx, floating } from '../ui'
import { useMapStore } from '../store'
import { unit } from '../format'
import { toolHint } from '../editorTools'

// Kalimat panduan sesuai alat dan langkah yang sedang berjalan
function hint(ed: ReturnType<typeof useEditor.getState>, nSel: number): string {
  const n = ed.draft.length
  // muat satu baris di 1280–1920; rincian lengkap ada di bantuan (?)
  switch (ed.tool) {
    case 'stair': return n ? 'Klik lagi di titik sama / Enter = ukuran pas · atau klik sudut seberang · Esc batal' : toolHint('tool:stair')
    case 'void': return n ? 'Klik sudut seberang void · Esc batal' : toolHint('tool:void')
    case 'rect': case 'brect':
      return n ? 'Sudut seberang · ketik 5x3 Enter · Shift persegi · Esc batal' : ed.tool === 'brect' && ed.shape === 'floor' ? 'Klik sudut pertama bentuk lantai · snap sudut/tengah' : toolHint(`tool:${ed.tool}`)
    case 'poly': case 'bpoly':
      return n ? `Titik ${n + 1}: klik/ketik 4 atau 4a90 · ${n >= 3 ? 'Enter selesai · ' : ''}Backspace undo` : toolHint(`tool:${ed.tool}`)
    case 'split': return n ? 'Klik akhir garis belah · ketik 4 atau 4a90 · Esc batal' : toolHint('tool:split')
    case 'door': return toolHint('tool:door')
    case 'device': return toolHint(`tool:device-${ed.deviceType}`)
    case 'link': return ed.linkFrom ? 'Klik tujuan · Shift+klik banyak kabel · klik asal selesai' : toolHint('tool:link')
    case 'ruler': return n === 1 ? 'Klik titik kedua · atau ketik jarak lalu Enter' : toolHint('tool:ruler')
    case 'pin': return toolHint('tool:pin')
    default:
      return ed.mode === 'building' ? (ed.shape === 'floor' ? 'Bentuk lantai: seret handle · B/P gambar ulang · F zoom' : 'Mode gedung: seret handle denah · klik gedung lain · F zoom')
        : nSel ? `${nSel} terpilih · panah geser · R putar · L kunci · Delete hapus` : toolHint('tool:select')
  }
}

// Versi sentuh (ponsel): tanpa kata Klik/Esc/Enter/Shift, tanpa pintasan keyboard
function hintTouch(ed: ReturnType<typeof useEditor.getState>, nSel: number): string {
  const n = ed.draft.length
  switch (ed.tool) {
    case 'stair': return n ? 'Ketuk Taruh di sini untuk ukuran pas, atau ketuk sudut seberang' : 'Ketuk ujung bawah tangga'
    case 'void': return n ? 'Ketuk sudut seberang void' : 'Ketuk sudut pertama void'
    case 'rect': case 'brect':
      return n ? 'Ketuk sudut seberang, atau ketik ukuran 5x3' : ed.tool === 'brect' && ed.shape === 'floor' ? 'Ketuk sudut pertama bentuk lantai' : 'Ketuk sudut pertama ruangan'
    case 'poly': case 'bpoly': return n ? `Ketuk titik ${n + 1}, atau ketik panjang 4 atau 4a90` : 'Ketuk titik pertama poligon'
    case 'split': return n ? 'Ketuk ujung garis belah' : 'Ketuk awal garis belah'
    case 'door': return 'Ketuk sisi ruangan untuk menaruh pintu'
    case 'device': return `Ketuk peta untuk menaruh ${ed.deviceType}`
    case 'link': return ed.linkFrom ? 'Ketuk perangkat tujuan kabel' : 'Ketuk perangkat asal kabel'
    case 'ruler': return n === 1 ? 'Ketuk titik kedua, atau ketik jarak' : 'Ketuk titik pertama untuk mengukur'
    case 'pin': return 'Ketuk peta untuk menaruh pin isu'
    default:
      if (ed.mode === 'building') return ed.shape === 'floor' ? 'Seret handle bentuk lantai · selesai lewat Properti' : 'Seret handle denah · ketuk gedung lain · kembali lewat Properti'
      return nSel ? `${nSel} terpilih · seret untuk geser` : ed.multiTap ? 'Ketuk objek untuk menambah ke pilihan' : 'Ketuk objek untuk memilih'
  }
}

// Tombol langkah gambar sentuh: pemanggil fungsi store yang sama dengan Enter (finishPoly), Backspace (popDraft), Esc (cancelDraft)
type Step = { label: string; disabled?: boolean; primary?: boolean; run: () => void }
type Ed = ReturnType<typeof useEditor.getState>
function touchSteps(ed: Ed): Step[] {
  const n = ed.draft.length
  if (ed.tool === 'link' && ed.linkFrom) return [
    { label: 'Selesai kabel', primary: true, run: () => { ed.setMultiTap(false); ed.cancelDraft() } },
    { label: 'Batal', run: () => ed.cancelDraft() },
  ]
  if (!n) return []
  if (ed.tool === 'poly' || ed.tool === 'bpoly') return [
    { label: 'Undo titik', run: () => { ed.setNumInput(''); ed.popDraft() } },
    // ukuran yang sudah diketik dijadikan titik dulu (seperti Enter), lalu bentuk ditutup
    { label: 'Buat', primary: true, disabled: n < 3, run: () => { if (useEditor.getState().numInput) useEditor.getState().commitTyped(); useEditor.getState().finishPoly() } },
    { label: 'Batal', run: () => ed.cancelDraft() },
  ]
  if (ed.tool === 'split' || ed.tool === 'ruler') return [
    { label: 'Undo titik', run: () => { ed.setNumInput(''); ed.popDraft() } },
    { label: 'Batal', run: () => ed.cancelDraft() },
  ]
  if (ed.tool === 'stair') return [
    { label: 'Taruh di sini', primary: true, run: () => useEditor.getState().finishPoly() }, // tangga ukuran pas di titik pertama
    { label: 'Batal', run: () => ed.cancelDraft() },
  ]
  return [{ label: 'Batal', run: () => ed.cancelDraft() }] // rect, brect, void: baru satu sudut
}
// Alat yang menerima ukuran ketikan (sama dengan daftar di editorStore.typeKey)
const NUMERIC = ['rect', 'brect', 'stair', 'void', 'poly', 'bpoly', 'ruler', 'split']
const RECT = ['rect', 'brect', 'stair', 'void']

const GRIDS = [0, 0.5, 1, 2, 5]
const nextGrid = (g: number) => GRIDS[(GRIDS.indexOf(g) + 1) % GRIDS.length]
const fmtGrid = (g: number) => `${g} m`.replace('.', ',')

// Bilah status satu baris di bawah dok: petunjuk alat aktif di kiri; kanan = sakelar Snap, Grid (klik bergilir), Ortho, Magnet, lalu bantuan
export default function Hud({ mobile = false }: { mobile?: boolean }) {
  const ed = useEditor()
  const p = usePointer((s) => s.p)
  const sync = useSync((s) => s.status)
  const nSel = ed.selectedIds.length
  // Mode fokus: posisi kursor dalam meter dari pojok kiri-bawah gedung (titik nol penggaris), bukan lintang/bujur
  const buildingId = useMapStore((s) => s.buildingId)
  const outline = useDataStore((s) => s.data?.buildings.find((b) => b.id === buildingId)?.outline) as Pt[] | undefined
  const local = ed.focus && p && outline?.length ? (() => { const b = bbox(outline), m = mPerDeg((b.minY + b.maxY) / 2); return [(p[0] - b.minX) * m.x, (p[1] - b.minY) * m.y] })() : null
  const text = mobile ? hintTouch(ed, nSel) : hint(ed, nSel)
  const steps = mobile ? touchSteps(ed) : []
  const typed = mobile && NUMERIC.includes(ed.tool) && ed.draft.length > 0 // ukuran diketik lewat kolom, bukan chip
  const btnBase = 'inline-flex h-11 min-w-11 flex-none cursor-pointer items-center justify-center gap-1 rounded-ctl border px-3 text-body font-title whitespace-nowrap disabled:cursor-default disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent)'
  const btn = cx(btnBase, 'border-(--color-border) bg-(--color-bg) text-(--color-fg) enabled:active:bg-(--color-surface)')
  const btnPrimary = cx(btnBase, 'border-transparent bg-(--color-accent-fill) text-(--color-on-fill) enabled:active:opacity-85')
  const chips = (
    <>
      {ed.numInput && !typed && (
        <span className="inline-flex flex-none items-center gap-1 rounded-chip bg-(--color-accent-fill) px-2 py-0.5 text-body font-title text-(--color-on-fill)">
          <Keyboard aria-hidden="true" className="size-4 shrink-0" />
          {ed.numInput}
        </span>
      )}
      {ed.snapLabel && (
        <span className="inline-flex flex-none items-center gap-1 rounded-chip bg-(--color-surface-success) px-2 py-0.5 font-title text-(--color-success)">
          <Crosshair aria-hidden="true" className="size-4 shrink-0" />
          {ed.snapLabel}
        </span>
      )}
      {ed.toolLock && (
        <span className="inline-flex flex-none items-center gap-1 rounded-chip bg-(--color-surface-accent) px-2 py-0.5 font-title text-(--color-accent)">
          <Lock aria-hidden="true" className="size-4 shrink-0" />
          Alat ditahan
        </span>
      )}
      {ed.notice && (
        <span role="status" className="flex-none rounded-chip bg-(--color-surface-error) px-2 py-0.5 font-title text-(--color-error)">
          {ed.notice}
        </span>
      )}
      {local && <span className="flex-none text-(--color-muted) tabular-nums">x {unit(local[0], 'm', 2)} · y {unit(local[1], 'm', 2)}</span>}
      {sync !== 'online' && <span className="flex-none font-title text-(--color-error)">Offline</span>}
    </>
  )

  if (mobile) return (
    // Ponsel: petunjuk + chip, lalu satu baris langkah gambar dan ukuran ketikan; sakelar bantu dan "Tahan alat" ada di Lainnya / baris opsi alat
    <div className="pointer-events-auto w-full">
      <div className={cx(floating, 'enter flex flex-col gap-2 px-3 py-2 text-caption')}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="min-w-0 flex-[1_1_12rem]" title={text}>{text}</span>
          {chips}
        </div>
        {(steps.length > 0 || typed) && (
          <div role="group" aria-label="Langkah gambar" className="flex items-center gap-2">
            {typed && (
              <>
                <input
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="done"
                  aria-label="Ukuran ketikan"
                  placeholder={RECT.includes(ed.tool) ? 'Ukuran, mis. 5x3' : 'Jarak, mis. 4a90'}
                  value={ed.numInput}
                  onChange={(e) => ed.setNumInput(e.target.value.toLowerCase().replace(',', '.').replace(/[^0-9.xa]/g, ''))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ed.commitTyped() } }}
                  className="h-11 w-0 min-w-0 flex-1 rounded-ctl border border-(--color-border-strong) bg-(--color-bg) px-3 text-(--color-fg) tabular-nums focus-visible:outline-2 focus-visible:outline-(--color-accent)"
                />
                {/* papan angka desimal tidak punya huruf x / a */}
                <button type="button" aria-label={RECT.includes(ed.tool) ? 'Pemisah lebar dan tinggi (x)' : 'Pemisah panjang dan sudut (a)'} onClick={() => ed.setNumInput(ed.numInput + (RECT.includes(ed.tool) ? 'x' : 'a'))} className={btn}>
                  {RECT.includes(ed.tool) ? '×' : '∠'}
                </button>
                {ed.numInput && <button type="button" onClick={() => ed.commitTyped()} className={btnPrimary}>OK</button>}
              </>
            )}
            {!typed && <span className="flex-1" />}
            {steps.map((st) => (
              <button key={st.label} type="button" disabled={st.disabled} onClick={st.run} className={st.primary ? btnPrimary : btn}>
                {st.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )

  return (
    // Bilah sempit (ponsel/tablet): petunjuk dapat baris sendiri, tidak dipotong jadi "Klik p…"
    <div className="@container pointer-events-auto w-full">
    <div className={cx(floating, 'enter flex min-h-10 w-full flex-wrap items-center gap-x-3 pr-1.5 pl-3 text-caption @max-[519px]:py-1')}>
      <span className="min-w-0 flex-1 truncate @max-[519px]:basis-full @max-[519px]:whitespace-normal" title={text}>{text}</span>
      {chips}
      <div role="group" aria-label="Bantu gambar" className="flex flex-none items-center max-[700px]:overflow-x-auto">
        <StatusToggle label="Snap" on={ed.snapOn} onChange={ed.toggleSnap} title="Snap ke titik, tengah, dan garis sejajar (F3 · tahan Alt = mati sementara)" />
        <StatusToggle label="Grid" detail={ed.grid ? fmtGrid(ed.grid) : undefined} on={ed.grid > 0} onChange={() => ed.setGrid(nextGrid(ed.grid))} title="Grid snap: klik bergilir mati, 0,5, 1, 2, 5 m" />
        <StatusToggle label="Ortho" on={ed.ortho} onChange={ed.toggleOrtho} title="Ortho 45° (F8 · tahan Shift)" />
        <StatusToggle label="Magnet" on={ed.wallMagnet} onChange={ed.toggleWallMagnet} title="Magnet tembok untuk perangkat dan belokan kabel" />
        <span aria-hidden className="mx-1 h-4 w-px bg-(--color-border)" />
        <button
          type="button"
          aria-label="Bantuan dan pintasan"
          aria-pressed={ed.help}
          title="Bantuan dan pintasan (?)"
          onClick={() => ed.setHelp(!ed.help)}
          className={cx('grid size-7 cursor-pointer place-items-center rounded-ctl text-caption font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) pointer-coarse:size-11', ed.help ? 'bg-(--color-surface-accent) text-(--color-accent)' : 'text-(--color-muted)')}
        >
          ?
        </button>
      </div>
    </div>
    </div>
  )
}
