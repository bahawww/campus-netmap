import * as stylex from '@stylexjs/stylex'
import { cn } from '../ui/cn'

const TYPE_LABEL: Record<string, string> = {
  router: 'Router',
  switch: 'Switch',
  ap: 'Access point',
  server: 'Server',
  firewall: 'Firewall',
  other: 'Lainnya',
}

// Ikon H: wadah = bentuk lama (selaras dengan glif peta di src/deviceIcons.ts), piktogram di dalamnya.
const GLYPH: Record<string, { box: React.ReactNode; pic: string }> = {
  router: { box: <circle cx="8" cy="8" r="6.9" />, pic: 'M4.8 6.6h6M9.2 5l1.6 1.6-1.6 1.6M11.2 9.6h-6M6.8 8l-1.6 1.6 1.6 1.6' },
  switch: { box: <rect x="1.1" y="3.1" width="13.8" height="9.8" rx="2.2" />, pic: 'M4.4 6.4v3.2M6.8 6.4v3.2M9.2 6.4v3.2M11.6 6.4v3.2' },
  // Kotak bulat, bukan segitiga: segitiga di daftar terbaca sebagai ikon peringatan
  ap: { box: <rect x="1.6" y="1.6" width="12.8" height="12.8" rx="4.2" />, pic: 'M4.6 7.4a4.8 4.8 0 0 1 6.8 0M6.1 9.1a2.6 2.6 0 0 1 3.8 0M8 11.2v.1' },
  server: { box: <rect x="3.6" y="1.1" width="8.8" height="13.8" rx="2" />, pic: 'M6.2 4.6h3.6M6.2 7.2h3.6M8 11.6v.1' },
  firewall: { box: <path d="M8 1.1 14 3.4v4.2c0 3.6-2.4 6.1-6 7.3-3.6-1.2-6-3.7-6-7.3V3.4Z" />, pic: 'M2.4 6.2h11.2M2.6 9.6h10.8M8 2v4.2M5.6 6.2v3.4M10.4 6.2v3.4M8 9.6v4.6' },
  other: { box: <path d="M8 1.2 14.8 8 8 14.8 1.2 8Z" />, pic: 'M8 8v.1' },
}

export default function DeviceIcon({ type, className, xstyle, label }: { type: string; className?: string; xstyle?: stylex.StyleXStyles /* transisi Fase 4: hapus xstyle */; label?: string | false }) {
  const sr = label === false ? null : (label ?? TYPE_LABEL[type] ?? TYPE_LABEL.other)
  const g = GLYPH[type] ?? GLYPH.other
  const sx = stylex.props(xstyle)
  // Ukuran bawaan hanya bila pemanggil tidak memberi ukuran sendiri: utilitas Tailwind menang atas xstyle StyleX (src/layers.css)
  const sized = !!xstyle || /(?:^|\s)(?:w|h|size)-/.test(className ?? '')
  return (
    <>
      <svg viewBox="0 0 16 16" aria-hidden="true" className={cn('inline-block shrink-0 text-muted', !sized && 'w-4 h-4', className, sx.className)} style={sx.style} fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
        {g.box}
        <path d={g.pic} data-pictogram="" />
      </svg>
      {sr && <span className="sr-only">{sr}</span>}
    </>
  )
}
