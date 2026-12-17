import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Kasus Laporan: xstyle `display: { default: null, print: 'none' }` menghapus display bawaan komponen (PageHeader flex -> block).
// Pada xstyle (dipasang terakhir) default harus berisi display aslinya, bukan null.
const FILES = ['src/screens/Laporan.tsx', 'src/screens/Monitoring.tsx', 'src/screens/NetworkPressure.tsx']

describe('halaman Laporan/Pemantauan: display tidak boleh null di default', () => {
  for (const f of FILES) {
    it(f, () => {
      expect(readFileSync(f, 'utf8')).not.toMatch(/display:\s*\{\s*default:\s*null/)
    })
  }
})
