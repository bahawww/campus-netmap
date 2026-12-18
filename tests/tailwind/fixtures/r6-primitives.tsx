// Pelanggaran aturan 6: primitif src/ui tanpa size, variant, atau label.
// Baris LegacyButton memakai komponen lama dari jalur lain: tidak boleh dilaporkan.
import { Button, IconButton } from '@/ui'
import { Button as LegacyButton } from '../components/Legacy'

export function Aksi() {
  return (
    <div>
      <Button>Simpan</Button>
      <Button size="md">Batal</Button>
      <IconButton size="sm" icon={X} />
      <LegacyButton>Lama</LegacyButton>
    </div>
  )
}
const X = () => null
