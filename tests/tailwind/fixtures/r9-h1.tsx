// Pelanggaran aturan 9: dua <h1> dalam satu berkas tanpa penanda cabang saling lepas.
export function Layar({ a }: { a: boolean }) {
  return (
    <main>
      <h1 className="text-page">Satu</h1>
      {a && <h1 className="text-page">Dua</h1>}
    </main>
  )
}
