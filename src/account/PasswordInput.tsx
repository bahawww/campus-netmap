import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Eye, EyeOff, Sparkles } from '../icons'
import { toast } from '../toast'
import { randomPassword } from './roles'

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
}: {
  label: string
  name: string
  description?: string
  defaultValue?: string
  generate?: boolean
  autoComplete?: string
  error?: string
}) {
  const [value, setValue] = useState(defaultValue)
  const [shown, setShown] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState<number>()
  useLayoutEffect(() => {
    const el = box.current
    const control = el?.querySelector('input')?.parentElement
    if (!el || !control) return
    const place = () => setTop(control.getBoundingClientRect().top - el.getBoundingClientRect().top)
    place()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    ro?.observe(el)
    return () => ro?.disconnect()
  }, [])
  const fill = () => {
    const pass = randomPassword()
    setValue(pass)
    setShown(true)
    navigator.clipboard?.writeText(pass).then(() => toast.success('Sandi acak dibuat dan disalin'), () => toast.info('Sandi acak dibuat. Salin sebelum menyimpan.'))
  }
  return (
    <div ref={box} className="flex min-w-0 items-start gap-2">
      <div className="relative min-w-0 flex-1">
        <TextInput
          label={label}
          description={description}
          htmlName={name}
          size="sm"
          type={shown ? 'text' : 'password'}
          value={value}
          onChange={setValue}
          autoComplete={autoComplete}
          hasSpellCheck={false}
          status={error ? { type: 'error', message: error } : undefined}
          controlStyle={{ paddingInlineEnd: 32 }}
        />
        <span className="absolute right-0 flex h-7 items-center pr-0.5" style={{ top }}>
          <Button
            variant="ghost"
            size="sm"
            isIconOnly
            label={shown ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
            icon={shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
            onClick={() => setShown((v) => !v)}
          />
        </span>
      </div>
      {generate && <span className="shrink-0" style={{ marginTop: top }}><Button variant="secondary" size="sm" label="Buat acak" icon={<Sparkles aria-hidden="true" />} onClick={fill} /></span>}
    </div>
  )
}
