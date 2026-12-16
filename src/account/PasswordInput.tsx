import { useLayoutEffect, useRef, useState } from 'react'
import * as stylex from '@stylexjs/stylex'
import { Button } from '@astryxdesign/core/Button'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Eye, EyeOff, Sparkles } from '../icons'
import { toast } from '../toast'
import { useMedia } from '../shell/phone'
import { randomPassword } from './roles'

const styles = stylex.create({
  root: { display: 'flex', minWidth: 0, alignItems: 'flex-start', gap: '0.5rem' },
  field: { position: 'relative', minWidth: 0, flex: '1 1 0%' },
  eye: { position: 'absolute', right: 0, display: 'flex', height: '1.75rem', alignItems: 'center', paddingRight: '0.25rem' },
  gen: { flexShrink: 0 },
})

// Isian sandi (label di atas, error di bawah field) dengan tampilkan/sembunyikan dan, bila `generate`, buat sandi acak + salin.
// Tombol mata duduk di ujung kanan kotak isian (bukan melayang di sampingnya); Buat acak menempel sejajar kotak isian.
// Bukan InputGroup: grup ikut berlabel sama sehingga getByLabelText menemukan dua elemen.
// Pesan error Astryx mengalir di bawah kotak, jadi tombol diukur ke atas kotak isian (offsetTop), bukan ke dasar field.
// Nilai dipegang state (controlled) dan tetap terkirim lewat FormData karena `htmlName`.
export function PasswordInput({
  label,
  name,
  description,
  defaultValue = '',
  generate = false,
  autoComplete,
  error,
  size,
  onValue,
}: {
  label: string
  name: string
  description?: string
  defaultValue?: string
  generate?: boolean
  autoComplete?: string
  error?: string
  size: 'sm' | 'md'
  onValue?: (v: string) => void
}) {
  const [value, setValue] = useState(defaultValue)
  const [shown, setShown] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState<number>()
  const [h, setH] = useState<number>()
  useLayoutEffect(() => {
    const el = box.current
    const control = el?.querySelector('input')?.parentElement
    if (!el || !control) return
    const place = () => {
      const r = control.getBoundingClientRect()
      setTop(r.top - el.getBoundingClientRect().top)
      setH(r.height || undefined)
    }
    place()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [])
  const narrow = useMedia('(max-width: 1023.98px)')
  const fill = () => {
    const pass = randomPassword()
    setValue(pass)
    onValue?.(pass)
    setShown(true)
    navigator.clipboard?.writeText(pass).then(() => toast.success('Kata sandi acak dibuat dan disalin'), () => toast.info('Kata sandi acak dibuat. Salin sebelum menyimpan.'))
  }
  return (
    <div ref={box} {...stylex.props(styles.root)}>
      <div {...stylex.props(styles.field)}>
        <TextInput
          label={label}
          description={description}
          htmlName={name}
          size={size}
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={(v) => { setValue(v); onValue?.(v) }}
          autoComplete={autoComplete}
          hasSpellCheck={false}
          status={error ? { type: 'error', message: error } : undefined}
          controlStyle={{ paddingInlineEnd: narrow ? 44 : 32 }}
        />
        <span {...stylex.props(styles.eye)} style={{ top, height: h }}>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            label={shown ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            icon={shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            onClick={() => setShown((v) => !v)}
          />
        </span>
      </div>
      {generate && <span {...stylex.props(styles.gen)} style={{ marginTop: top }}><Button size={size} variant="secondary" label="Buat acak" icon={<Sparkles aria-hidden="true" />} onClick={fill} /></span>}
    </div>
  )
}
