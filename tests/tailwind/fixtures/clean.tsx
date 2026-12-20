// Contoh bersih: semua aturan lulus. Komentar boleh memuat #fff tanpa dilaporkan.
import { Button, IconButton } from '@/ui'

export function Kontrol() {
  return (
    <section className="bg-action text-fg border-line p-2 gap-3 text-body font-emphasis rounded-card md:px-6">
      <p className={`text-caption ${'text-fg-muted'}`}>Keterangan</p>
      <Button size="md" variant="primary" label="Simpan" />
      <IconButton size="sm" label="Tutup" icon={<X />} />
    </section>
  )
}
const X = () => null
