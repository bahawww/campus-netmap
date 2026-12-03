import { useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Eye, EyeOff, Sparkles } from '../icons'
import { toast } from '../components/ui/Toast'
import { randomPassword } from './roles'

// Isian sandi (label di atas, error di bawah field) dengan tampilkan/sembunyikan dan, bila `generate`, buat sandi acak + salin.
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
  const fill = () => {
    const pass = randomPassword()
    setValue(pass)
    setShown(true)
    navigator.clipboard?.writeText(pass).then(() => toast.success('Sandi acak dibuat dan disalin'), () => toast.info('Sandi acak dibuat. Salin sebelum menyimpan.'))
  }
  return (
    <div className="flex min-w-0 items-end gap-2">
      <div className="min-w-0 flex-1">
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
        />
      </div>
      <Button
        variant="ghost"
        size="sm"
        isIconOnly
        label={shown ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
        icon={shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        onClick={() => setShown((v) => !v)}
        className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
      />
      {generate && <Button variant="secondary" size="sm" label="Buat acak" icon={<Sparkles aria-hidden="true" />} onClick={fill} />}
    </div>
  )
}
