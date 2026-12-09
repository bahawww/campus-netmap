import { Children, isValidElement, type MouseEvent, type ReactElement, type ReactNode } from 'react'
import { Button as AstryxButton } from '@astryxdesign/core/Button'
import { IconButton as AstryxIconButton } from '@astryxdesign/core/IconButton'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { cx } from '../../ui'

// Adapter tipis ke Astryx untuk editor: call site lama tetap, markup-nya Astryx.
// Astryx butuh label teks (aksesibel), jadi teks children diambil dari node.
function textOf(n: ReactNode): string {
  return Children.toArray(n)
    .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : isValidElement<{ children?: ReactNode }>(c) ? textOf(c.props.children) : ''))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
}

// className dari call site hanya untuk tata letak (margin, flex-1, w-full): dibungkus, bukan diteruskan ke Astryx
const wrapCls = (className?: string) => cx('inline-flex', className?.replace('w-full', '').replace('flex-1', '').trim())
const fullWidth = (className?: string) => (className?.includes('w-full') || className?.includes('flex-1') ? '100%' : undefined)

type Variant = 'primary' | 'cta' | 'secondary' | 'ghost' | 'danger' | 'danger-solid'
const VARIANT = { primary: 'primary', cta: 'primary', secondary: 'secondary', ghost: 'ghost', danger: 'destructive', 'danger-solid': 'destructive' } as const

export interface EditorButtonProps {
  children: ReactNode
  variant?: Variant
  size?: 'sm' | 'md'
  icon?: ReactNode
  iconEnd?: ReactNode
  pressed?: boolean
  loading?: boolean
  disabled?: boolean
  title?: string
  'aria-label'?: string
  className?: string
  type?: 'button' | 'submit' | 'reset'
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
}

// Tombol teks. aria-label menggantikan nama aksesibel bila teks terlihat perlu berbeda. pressed = tombol toggle (aria-pressed), memakai ToggleButton.
export function Button({ children, variant = 'secondary', size = 'md', icon, iconEnd, pressed, loading, disabled, title, 'aria-label': ariaLabel, className, type = 'button', onClick }: EditorButtonProps) {
  const visible = textOf(children)
  const label = ariaLabel ?? visible
  const width = fullWidth(className)
  if (pressed !== undefined) {
    return (
      <span className={wrapCls(className)}>
        <ToggleButton label={label} size={size} isPressed={pressed} isDisabled={disabled} tooltip={title} icon={icon as ReactElement} onPressedChange={(_, e) => onClick?.(e as unknown as MouseEvent<HTMLButtonElement>)} />
      </span>
    )
  }
  return (
    <span className={wrapCls(className)}>
      <AstryxButton
        label={label}
        variant={VARIANT[variant]}
        size={size}
        type={type}
        width={width}
        icon={icon as ReactElement}
        endContent={iconEnd as ReactElement}
        isLoading={loading}
        isDisabled={disabled}
        tooltip={title}
        onClick={onClick}
      >
        {ariaLabel ? visible : null}
      </AstryxButton>
    </span>
  )
}

// Tombol ikon saja. Teks label hanya dipakai sebagai aria-label dan tooltip.
export function IconButton({ label, icon, variant = 'secondary', size = 'md', pressed, disabled, title, className, onClick }: {
  label: string
  icon: ReactNode
  variant?: 'secondary' | 'ghost'
  size?: 'sm' | 'md'
  pressed?: boolean
  disabled?: boolean
  title?: string
  className?: string
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
}) {
  if (pressed !== undefined) {
    return (
      <span className={wrapCls(className)}>
        <ToggleButton label={label} size={size} isIconOnly isPressed={pressed} isDisabled={disabled} tooltip={title ?? label} icon={icon as ReactElement} onPressedChange={(_, e) => onClick?.(e as unknown as MouseEvent<HTMLButtonElement>)} />
      </span>
    )
  }
  return (
    <span className={wrapCls(className)}>
      <AstryxIconButton label={label} variant={variant} size={size} icon={icon as ReactElement} isDisabled={disabled} tooltip={title ?? label} onClick={onClick} />
    </span>
  )
}

// Pilihan satu dari beberapa (pengganti ui/Segmented). Label ikon diberikan terpisah lewat icon.
export interface SegOption<T extends string> { value: T; label: string; icon?: ReactNode }
export function Segmented<T extends string>({ label, value, onChange, options, size = 'sm', block = false, className }: {
  label: string
  value: T | null
  onChange: (v: T) => void
  options: SegOption<T>[]
  size?: 'sm' | 'md'
  block?: boolean
  className?: string
}) {
  // 4+ segmen berikon tidak muat di panel 310 px tanpa memotong label: ikon dibuang, label penuh
  const showIcons = !(block && options.length > 3)
  return (
    <span className={block ? cx('flex w-full min-w-0', className) : wrapCls(className)}>
      <SegmentedControl label={label} value={value ?? ''} onChange={(v) => onChange(v as T)} size={size} layout={block ? 'fill' : 'hug'}>
        {options.map((o) => (
          <SegmentedControlItem key={o.value} value={o.value} label={o.label} icon={showIcons ? (o.icon as ReactElement) : undefined} />
        ))}
      </SegmentedControl>
    </span>
  )
}

// Kotak centang berlabel teks (pengganti <label class=chk><input type=checkbox>).
export function Check({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return <CheckboxInput label={textOf(children)} value={checked} onChange={(v) => onChange(v)} isDisabled={disabled} />
}
