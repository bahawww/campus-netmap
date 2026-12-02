import { useRef, useState, type InputHTMLAttributes } from 'react'
import { Eye, EyeOff, Sparkles } from '../icons'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import { toast } from '../components/ui/Toast'
import { randomPassword } from './roles'

// Isian sandi tak terkendali (nilai tetap dibaca dari DOM/FormData) dengan tombol tampilkan dan, bila `generate`, buat sandi acak + salin.
export function PasswordInput({ generate = false, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> & { generate?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  const [shown, setShown] = useState(false)
  const fill = () => {
    if (!ref.current) return
    ref.current.value = randomPassword()
    setShown(true)
    ref.current.focus()
    navigator.clipboard?.writeText(ref.current.value).then(() => toast.success('Sandi acak dibuat dan disalin'), () => toast.info('Sandi acak dibuat. Salin sebelum menyimpan.'))
  }
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <Input ref={ref} size="sm" type={shown ? 'text' : 'password'} minLength={8} spellCheck={false} className="pr-9 pointer-coarse:pr-12 font-mono" {...rest} />
        <button
          type="button"
          onClick={() => setShown((v) => !v)}
          aria-label={shown ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
          aria-pressed={shown}
          className="absolute top-1/2 right-1.5 inline-flex size-6 pointer-coarse:size-11 pointer-coarse:right-0 -translate-y-1/2 cursor-pointer items-center justify-center rounded-chip text-(--color-muted) hover:bg-(--color-surface-2) hover:text-(--color-fg) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
        >
          {shown ? <EyeOff aria-hidden="true" className="size-4 shrink-0" /> : <Eye aria-hidden="true" className="size-4" />}
        </button>
      </div>
      {generate && (
        <Button type="button" size="sm" variant="secondary" icon={<Sparkles aria-hidden="true" className="size-4 shrink-0" />} onClick={fill}>
          Buat acak
        </Button>
      )}
    </div>
  )
}
