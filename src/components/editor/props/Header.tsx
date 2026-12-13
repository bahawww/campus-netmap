import { useState, type ReactNode } from 'react'
import { X, type Icon } from '../../../icons'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../../styles/app.stylex'
import { fw, t, u } from '../../../styles/ui'
import { k } from '../kit/base'

// Kepala Properti: ikon jenis + nama yang bisa langsung diketik + ringkasan kecil + lepas pilihan
export function Header({ icon: Ic, name, nameLabel = 'Nama', placeholder, onName, rename, meta, onClose, form, extra, valid }: {
  icon: Icon
  name: string
  /** aria-label isian nama, mis. "Nama ruangan" */
  nameLabel?: string
  placeholder?: string
  /** undefined = nama hanya teks */
  onName?: (v: string) => void
  /** isian ditandai [data-rename] untuk F2 */
  rename?: boolean
  meta?: string
  onClose?: () => void
  /** id formulir WebMCP yang ikut membaca isian nama */
  form?: string
  extra?: ReactNode
  /** nilai tak valid tetap di kotak (bertepi merah), data tidak berubah */
  valid?: (v: string) => boolean
}) {
  const [txt, setTxt] = useState(name)
  const [seen, setSeen] = useState(name)
  if (name !== seen) { setSeen(name); setTxt(name) } // nilai berubah dari luar (undo, kolaborator): ikuti
  const bad = valid ? !valid(txt) : false
  return (
    <header {...stylex.props(s.head)}>
      <Ic aria-hidden {...stylex.props(k.i16, k.shrink, s.icon)} />
      <div {...stylex.props(s.body)}>
        {onName ? (
          <input
            aria-label={nameLabel}
            name={form ? 'name' : undefined}
            form={form}
            data-rename={rename ? '' : undefined}
            value={txt}
            placeholder={placeholder}
            aria-invalid={bad || undefined}
            onChange={(e) => { setTxt(e.target.value); if (!valid || valid(e.target.value)) onName(e.target.value) }}
            {...stylex.props(s.input, fw.title, t.body, k.colorsFast, k.ring0, bad && s.bad)}
          />
        ) : <h2 {...stylex.props(u.truncate, s.h2, fw.title, t.body)} title={name}>{name}</h2>}
        {meta && <p {...stylex.props(t.caption, s.meta)}>{meta}</p>}
        {extra}
      </div>
      {onClose && (
        <button type="button" aria-label="Lepas pilihan" title="Lepas pilihan (Esc)" onClick={onClose} {...stylex.props(s.close, k.ring0)}>
          <X aria-hidden {...stylex.props(k.i16)} />
        </button>
      )}
    </header>
  )
}

const s = stylex.create({
  head: { display: 'flex', alignItems: 'flex-start', gap: '0.5rem', borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: c.border, paddingInline: '0.875rem', paddingTop: '0.75rem', paddingBottom: '0.625rem' },
  icon: { marginTop: '0.375rem', color: c.accent },
  body: { minWidth: 0, flex: 1 },
  input: {
    marginInline: '-0.25rem', height: { default: 30, [bp.coarse]: '2.75rem' }, width: 'calc(100% + 0.5rem)', borderRadius: r.ctl, borderWidth: 1, borderStyle: 'solid',
    backgroundColor: { default: 'transparent', ':focus': c.bg }, paddingInline: '0.25rem', color: c.fg,
    borderColor: { default: 'transparent', ':hover': { default: null, [bp.hover]: c.border }, ':focus': c.accent },
  },
  // aria-invalid menang atas hover dan fokus (urutan CSS Tailwind lama)
  bad: { borderColor: c.error },
  h2: { paddingBlock: '0.25rem', color: c.fg },
  meta: { textWrap: 'pretty', overflowWrap: 'break-word', color: c.muted, fontVariantNumeric: 'tabular-nums' },
  close: {
    display: 'grid', width: { default: 30, [bp.coarse]: '2.75rem' }, height: { default: 30, [bp.coarse]: '2.75rem' }, flexShrink: 0, cursor: 'pointer', placeItems: 'center',
    borderRadius: r.ctl, color: c.muted,
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
  },
})
