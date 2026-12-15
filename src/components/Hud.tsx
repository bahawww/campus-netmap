import { Crosshair, Keyboard, Lock } from '../icons'
import { StatusToggle } from './editor/kit'
import { useSync } from '../collab'
import { useEditor, usePointer } from '../editorStore'
import { useDataStore } from '../dataStore'
import { bbox, mPerDeg, type Pt } from '../geo'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t, u, withClass } from '../styles/ui'
import { mf } from './mapFloat'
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
const fmtGrid = (g: number) => unit(g, 'm', g % 1 ? 1 : 0)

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
  const btn = stylex.props(s.btnBase, s.btnPlain)
  const btnPrimary = stylex.props(s.btnBase, s.btnPrimary)
  const chips = (
    <>
      {ed.numInput && !typed && (
        <span {...stylex.props(s.chip, t.body, fw.title, s.chipNum)}>
          <Keyboard aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />
          {ed.numInput}
        </span>
      )}
      {ed.snapLabel && (
        <span {...stylex.props(s.chip, fw.title, s.chipSnap)}>
          <Crosshair aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />
          {ed.snapLabel}
        </span>
      )}
      {ed.toolLock && (
        <span {...stylex.props(s.chip, fw.title, s.chipLock)}>
          <Lock aria-hidden="true" size={16} {...stylex.props(s.noShrink)} />
          Alat ditahan
        </span>
      )}
      {ed.notice && (
        <span role="status" {...stylex.props(s.notice, fw.title)}>
          {ed.notice}
        </span>
      )}
      {local && <span {...stylex.props(s.local)}>x {unit(local[0], 'm', 2)} · y {unit(local[1], 'm', 2)}</span>}
      {sync !== 'online' && <span {...stylex.props(s.offline, fw.title)}>Offline</span>}
    </>
  )

  if (mobile) return (
    // Ponsel: petunjuk + chip, lalu satu baris langkah gambar dan ukuran ketikan; sakelar bantu dan "Tahan alat" ada di Lainnya / baris opsi alat
    <div {...stylex.props(s.wrap)}>
      <div {...withClass('nm-material', stylex.props(u.enter, mf.float, s.barMobile, t.caption))}>
        <div {...stylex.props(s.hintRow)}>
          <span {...stylex.props(s.hintM)} title={text}>{text}</span>
          {chips}
        </div>
        {(steps.length > 0 || typed) && (
          <div role="group" aria-label="Langkah gambar" {...stylex.props(s.steps)}>
            {typed && (
              <>
                {/* native: isian ukuran, kontrol per-ketik di editor */}
                <input
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="done"
                  aria-label="Ukuran ketikan"
                  placeholder={RECT.includes(ed.tool) ? 'Ukuran, mis. 5x3' : 'Jarak, mis. 4a90'}
                  value={ed.numInput}
                  onChange={(e) => ed.setNumInput(e.target.value.toLowerCase().replace(',', '.').replace(/[^0-9.xa]/g, ''))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ed.commitTyped() } }}
                  {...stylex.props(s.numField)}
                />
                {/* papan angka desimal tidak punya huruf x / a */}
                <button type="button" aria-label={RECT.includes(ed.tool) ? 'Pemisah lebar dan tinggi (x)' : 'Pemisah panjang dan sudut (a)'} onClick={() => ed.setNumInput(ed.numInput + (RECT.includes(ed.tool) ? 'x' : 'a'))} {...btn}>
                  {RECT.includes(ed.tool) ? '×' : '∠'}
                </button>
                {ed.numInput && <button type="button" onClick={() => ed.commitTyped()} {...btnPrimary}>OK</button>}
              </>
            )}
            {!typed && <span {...stylex.props(s.flex1)} />}
            {/* native: tombol langkah gambar target sentuh 44 px berbingkai; Astryx Button lg 38 px tanpa bingkai (dicoba, lebih buruk) */}
            {steps.map((st) => (
              <button key={st.label} type="button" disabled={st.disabled} onClick={st.run} {...(st.primary ? btnPrimary : btn)}>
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
    <div {...stylex.props(s.wrap, s.container)}>
    <div {...withClass('nm-material', stylex.props(u.enter, mf.float, s.bar, t.caption))}>
      <span {...stylex.props(u.truncate, s.hintD)} title={text}>{text}</span>
      {chips}
      <div role="group" aria-label="Bantu gambar" {...stylex.props(s.aids)}>
        <StatusToggle label="Snap" on={ed.snapOn} onChange={ed.toggleSnap} title="Snap ke titik, tengah, dan garis sejajar (F3 · tahan Alt = mati sementara)" />
        <StatusToggle label="Grid" detail={ed.grid ? fmtGrid(ed.grid) : undefined} on={ed.grid > 0} onChange={() => ed.setGrid(nextGrid(ed.grid))} title="Grid snap: klik bergilir mati, 0,5, 1, 2, 5 m" />
        <StatusToggle label="Ortho" on={ed.ortho} onChange={ed.toggleOrtho} title="Ortho 45° (F8 · tahan Shift)" />
        <StatusToggle label="Magnet" on={ed.wallMagnet} onChange={ed.toggleWallMagnet} title="Magnet tembok untuk perangkat dan belokan kabel" />
        <span aria-hidden {...stylex.props(s.sep)} />
        {/* native: sakelar ? kecil (aria-pressed) di bilah status, bukan tombol aksi biasa */}
        <button
          type="button"
          aria-label="Bantuan dan pintasan"
          aria-pressed={ed.help}
          title="Bantuan dan pintasan (?)"
          onClick={() => ed.setHelp(!ed.help)}
          {...stylex.props(s.helpBtn, t.caption, fw.title, ed.help ? s.helpOn : s.helpOff)}
        >
          ?
        </button>
      </div>
    </div>
    </div>
  )
}

const focusRing = {
  outlineStyle: { default: null, ':focus-visible': 'solid' },
  outlineWidth: { default: null, ':focus-visible': 2 },
  outlineOffset: { default: null, ':focus-visible': 2 },
  outlineColor: { default: null, ':focus-visible': c.accent },
} as const

const s = stylex.create({
  noShrink: { flexShrink: 0 },
  wrap: { pointerEvents: 'auto', width: '100%' },
  container: { containerType: 'inline-size' },
  barMobile: { display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingInline: '0.75rem', paddingBlock: '0.5rem' },
  hintRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.5rem', rowGap: '0.25rem' },
  hintM: { minWidth: 0, flex: '1 1 12rem' },
  steps: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  flex1: { flex: 1 },
  bar: {
    display: 'flex', minHeight: '2.5rem', width: '100%', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.75rem', paddingRight: '0.5rem', paddingLeft: '0.75rem',
    paddingBlock: { default: null, '@container (width < 519px)': '0.25rem' },
  },
  hintD: {
    minWidth: 0, flex: 1,
    flexBasis: { default: null, '@container (width < 519px)': '100%' },
    whiteSpace: { default: 'nowrap', '@container (width < 519px)': 'normal' },
  },
  aids: { display: 'flex', flex: 'none', alignItems: 'center', overflowX: { default: null, '@media (width < 700px)': 'auto' } },
  sep: { marginInline: '0.25rem', height: '1rem', width: 1, backgroundColor: c.border },
  helpBtn: {
    display: 'grid', width: { default: '1.75rem', [bp.coarse]: '2.75rem' }, height: { default: '1.75rem', [bp.coarse]: '2.75rem' }, cursor: 'pointer', placeItems: 'center', borderRadius: r.pill,
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
    ...focusRing,
  },
  helpOn: { color: c.accent, backgroundColor: { default: c.surfaceAccent, ':hover': { default: null, [bp.hover]: c.surface } } },
  helpOff: { color: c.muted, backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } } },
  chip: { display: 'inline-flex', flex: 'none', alignItems: 'center', gap: '0.25rem', borderRadius: r.pill, paddingInline: '0.5rem', paddingBlock: '0.125rem' },
  chipNum: { backgroundColor: c.accentFill, color: c.onFill },
  chipSnap: { backgroundColor: c.surfaceSuccess, color: c.success },
  chipLock: { backgroundColor: c.surfaceAccent, color: c.accent },
  notice: { flex: 'none', borderRadius: r.pill, backgroundColor: c.surfaceError, paddingInline: '0.5rem', paddingBlock: '0.125rem', color: c.error },
  local: { flex: 'none', color: c.muted, fontVariantNumeric: 'tabular-nums' },
  offline: { flex: 'none', color: c.error },
  numField: {
    height: '2.75rem', width: 0, minWidth: 0, flex: 1, borderRadius: r.pill,
    borderColor: c.borderStrong, borderWidth: 1, borderStyle: 'solid', backgroundColor: c.bg, paddingInline: '0.75rem', color: c.fg, fontVariantNumeric: 'tabular-nums',
    outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent },
  },
  btnBase: {
    display: 'inline-flex', height: '2.75rem', minWidth: '2.75rem', flex: 'none', cursor: { default: 'pointer', ':disabled': 'default' }, alignItems: 'center', justifyContent: 'center', gap: '0.25rem',
    borderRadius: r.pill, borderWidth: 1, borderStyle: 'solid', paddingInline: '0.75rem', fontSize: 'var(--text-body)', lineHeight: 'var(--text-body--line-height)',
    fontWeight: 'var(--font-weight-title)', whiteSpace: 'nowrap',
    ...focusRing,
  },
  btnPlain: {
    borderColor: c.border, color: c.fg,
    backgroundColor: { default: c.bg, ':enabled:active': c.surface },
    opacity: { default: null, ':disabled': 0.4 },
  },
  btnPrimary: {
    borderColor: 'transparent', color: c.onFill,
    backgroundColor: c.accentFill,
    opacity: { default: null, ':disabled': 0.4, ':enabled:active': 0.85 },
  },
})
