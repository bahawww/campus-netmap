import { memo, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '../../ui/cn'
import { glide } from './glide'

const EXIT_MS = 280 // --motion-dur-page (240 ms) + kelonggaran dua frame

// Selama gerak keluar isi terakhir ditahan: pilihan sudah kosong, jadi anak yang baru sudah bukan isi kartu ini
const Held = memo(function Held({ children }: { open: boolean; children: ReactNode }) { return children }, (_, next) => !next.open)

/**
 * Panel melayang yang masuk/keluar halus dan baru dilepas setelah gerak keluar. Transisi CSS (bukan keyframe) supaya buka-tutup
 * cepat berbalik arah dari posisi terakhir; pelepasan memakai timer, jadi animasi yang tak pernah selesai tidak menahan panel.
 * Terpasang dalam keadaan terbuka (kembali dari Topologi, masuk mode edit) = langsung di tempat.
 */
export function Slide({ open, from, className, style, children }: { open: boolean; from: 'left' | 'right'; className?: string; style?: CSSProperties; children: ReactNode }) {
  const [s, setS] = useState({ open, kept: open, moved: false })
  if (s.open !== open) setS({ open, kept: true, moved: true })
  useEffect(() => {
    if (s.open || !s.kept) return
    // Hitung dari frame pertama gerak: render peta yang berat di awal tidak boleh memakan habis waktu keluarnya
    let t = 0
    const raf = requestAnimationFrame(() => { t = window.setTimeout(() => setS((p) => ({ ...p, kept: false })), EXIT_MS) })
    return () => { cancelAnimationFrame(raf); clearTimeout(t) }
  }, [s])
  if (!s.kept) return null
  // Kiri: panel menempel tepi, meluncur utuh. Kanan: kartu melayang, bergeser sedikit sambil memudar.
  const left = from === 'left'
  return (
    <div
      inert={!open || undefined}
      className={cn(className, !open && (left ? '-translate-x-full' : 'translate-x-8 opacity-0'), s.moved && (left ? 'starting:-translate-x-full' : 'starting:translate-x-8 starting:opacity-0'))}
      style={{ ...style, transition: glide(open, 'translate', 'opacity') }}
    >
      <Held open={open}>{children}</Held>
    </div>
  )
}
