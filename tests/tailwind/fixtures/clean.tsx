// Contoh bersih: semua aturan lulus. Komentar boleh memuat #fff tanpa dilaporkan.
import { Button, IconButton } from '@/ui'

export function Kontrol() {
  return (
    <section className="bg-cta text-fg border-hairline p-2 gap-3 text-body font-title rounded-card md:px-6">
      <p className={`text-caption ${'text-muted'}`}>Keterangan</p>
      <Button size="md" variant="primary">Simpan</Button>
      <IconButton size="sm" label="Tutup" icon={X} />
    </section>
  )
}
const X = () => null
