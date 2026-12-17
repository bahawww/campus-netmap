// Berkas setengah-porting (Fase 3): gaya StyleX lama dan Astryx hidup berdampingan dengan kelas Tailwind dan primitif src/ui.
// Tidak boleh dilaporkan aturan mana pun.
import * as stylex from '@stylexjs/stylex'
import { Button as OldButton } from '@astryxdesign/core/Button'
import { Button } from '@/ui'

const s = stylex.create({
  lama: { color: '#112233', padding: '13px', fontSize: 13, borderRadius: 7, backgroundColor: 'rgba(0,0,0,0.5)' },
})

export function Setengah() {
  return (
    <section className="flex gap-3 rounded-card bg-surface text-body dark:bg-bg">
      <h1 {...stylex.props(s.lama)}>Judul</h1>
      <OldButton>Lama tanpa size</OldButton>
      <Button size="md" variant="primary">Baru</Button>
      <button className="h-8 coarse:h-11 cursor-pointer hover:bg-fill-tertiary">Tombol</button>
      <div style={{ padding: 16, fontWeight: 'var(--font-weight-title)' }} />
    </section>
  )
}
