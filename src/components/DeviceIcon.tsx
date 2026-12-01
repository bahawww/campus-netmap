import { cx } from '../ui'

const TYPE_LABEL: Record<string, string> = {
  router: 'Router',
  switch: 'Switch',
  ap: 'Access point',
  server: 'Server',
  other: 'Lainnya',
}

// Ikon bentuk perangkat tunggal (selaras 1:1 dengan glif SDF di peta dan legenda, PLAN.md §5):
// router = lingkaran, switch = persegi, ap = kipas/segitiga, server = persegi panjang tegak, lainnya = belah ketupat.
export default function DeviceIcon({ type, className, label }: { type: string; className?: string; label?: string | false }) {
  const sr = label === false ? null : (label ?? TYPE_LABEL[type] ?? TYPE_LABEL.other)
  return (
    <>
      <svg viewBox="0 0 16 16" aria-hidden="true" className={cx('inline-block size-4 shrink-0 text-(--color-muted)', className)} fill="currentColor">
        {type === 'router' ? (
          <circle cx="8" cy="8" r="5.5" />
        ) : type === 'switch' ? (
          <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" />
        ) : type === 'ap' ? (
          <path d="M8 2 14 13.5Q8 11.5 2 13.5Z" />
        ) : type === 'server' ? (
          <rect x="4" y="1.5" width="8" height="13" rx="1.2" />
        ) : (
          <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" />
        )}
      </svg>
      {sr && <span className="sr-only">{sr}</span>}
    </>
  )
}
