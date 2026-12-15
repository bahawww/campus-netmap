import { useMapStore } from '../store'
import type { Floor } from '../types'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { t, fw, u, withClass } from '../styles/ui'
import { mf } from './mapFloat'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'

const styles = stylex.create({
  root: {
    position: 'absolute',
    top: { default: '50%', '@media (width < 700px)': '9.75rem' },
    zIndex: 6,
    display: 'flex',
    maxHeight: { default: '70%', '@media (width < 700px)': 'calc(100% - 13.75rem)' },
    translate: { default: '0 -50%', '@media (width < 700px)': '0 0' },
    flexDirection: 'column',
    overflow: 'hidden',
  },
  // ponsel: rail lantai pindah ke kiri supaya kolom kanan bebas untuk tumpukan kontrol peta; di bawah sisakan atribusi 44
  right: { right: '0.75rem' },
  rightPhone: { right: { default: '0.75rem', '@media (width < 700px)': 'auto' }, left: { default: null, '@media (width < 700px)': '1rem' } },
  list: { display: 'flex', minHeight: 0, flexDirection: 'column', gap: '0.125rem', overflowY: 'auto', padding: '0.25rem' },
  btn: {
    width: { default: '2.25rem', [bp.coarse]: '2.75rem' },
    height: { default: '2.25rem', [bp.coarse]: '2.75rem' },
    flexShrink: 0,
    cursor: 'pointer',
    borderRadius: r.pill,
    fontVariantNumeric: 'tabular-nums',
    transitionProperty: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
    outlineOffset: { default: null, ':focus-visible': 2 },
  },
  on: { backgroundColor: c.accentFill, color: c.onFill },
  off: {
    color: { default: c.muted, ':hover': { default: c.muted, [bp.hover]: c.fg } },
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
  },
})

// Tombol ganti lantai, lantai tertinggi di atas (pola umum peta indoor).
// `right` (px): editor desktop menggeser rail ke kiri kolom Properti, satu kolom dengan kontrol kamera; 156 px atas/bawah bebas untuk kontrol & dok.
// `below` (px): tanpa panel Properti kontrol kamera turun di bawah bilah atas, rail mulai di bawahnya.
// `mobileEdit`: editor ponsel, di bawah bilah atas (52 + 12 + jarak) dan menyisakan ruang untuk dok alat di bawah.
export default function FloorSwitcher({ floors, right, below, mobileEdit }: { floors: Floor[]; right?: number; below?: number; mobileEdit?: boolean }) {
  const level = useMapStore((s) => s.level)
  const setLevel = useMapStore((s) => s.setLevel)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        const val = Number(fd.get('level'))
        if (Number.isFinite(val)) setLevel(val)
      }}
      {...webmcpFormProps({
        name: 'switch_floor',
        description: 'Switch the active building floor level on the indoor campus map.',
        autoSubmit: true,
      })}
      {...withClass('nm-material', stylex.props(mf.float, mf.pill, styles.root, mobileEdit ? styles.right : styles.rightPhone))}
      style={mobileEdit ? { top: 76, translate: 'none', maxHeight: 'max(calc(100% - 76px - 13rem), 5.75rem)' } : right === undefined ? undefined : below ? { right, top: below, translate: 'none', maxHeight: `max(calc(100% - ${below + 156}px), 5.75rem)` } : { right, maxHeight: 'calc(100% - 312px)' }}
          >
      <select
        name="level"
        value={level}
        onChange={(e) => setLevel(Number(e.target.value))}
        aria-label="Pilih lantai"
        {...stylex.props(u.srOnly)}
        {...webmcpParamProps('Zero-based floor level index (0 = floor 1, 1 = floor 2, etc.).')}
      >
        {floors.map((f) => (
          <option key={f.level} value={f.level}>
            {f.level + 1} - {f.name}
          </option>
        ))}
      </select>
      <div {...stylex.props(styles.list)}>
      {/* native: ubin lantai (segmen bergaya, aria-pressed) */}
      {[...floors].reverse().map((f) => (
        <button
          key={f.level}
          type="button"
          aria-label={`Lantai ${f.level + 1}: ${f.name}`}
          aria-pressed={f.level === level}
          {...stylex.props(styles.btn, t.body, fw.title, f.level === level ? styles.on : styles.off)}
          onClick={() => setLevel(f.level)}
          title={f.name}
        >
          {f.level + 1}
        </button>
      ))}
      </div>
    </form>
  )
}
