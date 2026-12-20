// Daftar faset multi-pilih (Dropdown R): cari, kelompok Dipilih/Lainnya, centang, jumlah mati, "Hanya ini".
// Berlaku langsung; dipakai di popover chip (desktop) dan di panel filter menyatu (ponsel).
import { useState, type KeyboardEvent } from 'react'
import { CheckboxInput, TextInput } from '../ui'
import { Search } from '../icons'

export interface FacetOption {
  value: string
  label: string
  /** Tanpa jumlah: filter yang tidak menghitung (Log) */
  total?: number
  down?: number
}

// inline: di dalam panel (bukan popover) tanpa kaki petunjuk; panel sendiri yang menjelaskan cara menutup
export function FacetList({ label, options, selected, onChange, inline = false }: { label: string; options: FacetOption[]; selected: string[]; onChange: (next: string[]) => void; inline?: boolean }) {
  const [kw, setKw] = useState('')
  // Kelompok dibekukan saat dibuka: baris tidak berpindah tempat (dan fokus tidak hilang) saat dicentang
  const [pinned] = useState(() => new Set(selected))
  const match = options.filter((o) => o.label.toLowerCase().includes(kw.trim().toLowerCase()))
  const groups = [
    { title: 'Dipilih', items: match.filter((o) => pinned.has(o.value)) },
    { title: 'Lainnya', items: match.filter((o) => !pinned.has(o.value)) },
  ].filter((g) => g.items.length)

  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const boxes = [...e.currentTarget.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not(:disabled)')]
    if (!boxes.length) return
    e.preventDefault()
    const at = boxes.indexOf(document.activeElement as HTMLInputElement)
    boxes[(at + (e.key === 'ArrowDown' ? 1 : -1) + boxes.length) % boxes.length]!.focus()
  }

  return (
    <div className="flex flex-col gap-2" onKeyDown={move}>
      {/* Pencarian hanya bila daftarnya panjang; 4 jenis atau 3 tingkat cukup dipindai mata */}
      {options.length > 6 && <TextInput
        type="search"
        label={`Cari ${label.toLowerCase()}`}
        isLabelHidden
        placeholder={`Cari ${label.toLowerCase()}`}
        startIcon={<Search aria-hidden="true" size={16} />}
        value={kw}
        onChange={setKw}
        size="sm"
      />}
      <div className="flex flex-col max-h-65 overflow-y-auto" role="group" aria-label={label}>
        {groups.map((g, gi) => (
          <div key={g.title} className={gi > 0 ? 'mt-1 border-t border-line pt-1' : undefined}>
            {g.items.map((o) => {
              const on = selected.includes(o.value)
              const disabled = o.total === 0 && !on
              const toggle = (checked: boolean) => onChange(checked ? [...selected, o.value] : selected.filter((v) => v !== o.value))
              return (
                // Seluruh baris (44px di layar sentuh) ikut mencentang, bukan hanya kotak dan label 24px; tombol di dalamnya tetap bekerja sendiri
                <div key={o.value} className="group flex min-h-8 items-center gap-2 rounded-inset px-2 hover:bg-surface-subtle coarse:min-h-11"
                  onClick={(e) => { if (!disabled && !(e.target as Element).closest('button,input,label')) toggle(!on) }}>
                  <div className="flex-1 min-w-max whitespace-nowrap">
                    <CheckboxInput
                      label={o.label}
                      size="sm"
                      value={on}
                      isDisabled={disabled}
                      onChange={toggle}
                    />
                  </div>
                  {(o.total ?? 0) > 0 && (
                    <button type="button" className="cursor-pointer border-0 bg-transparent px-1 text-caption text-interactive opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 coarse:self-stretch coarse:opacity-100" aria-label={`Hanya ${o.label}`} onClick={() => onChange([o.value])}>
                      Hanya ini
                    </button>
                  )}
                  <span className="text-caption tabular-nums text-fg-muted whitespace-nowrap">
                    {/* Semua mati (mis. saringan Mati aktif): satu angka, bukan "4 mati 4" */}
                    {(o.down ?? 0) > 0 && o.down === o.total ? <span className="text-status-danger me-1">{o.down} mati</span> : (
                      <>{(o.down ?? 0) > 0 && <span className="text-status-danger me-1">{o.down} mati dari</span>}{o.total}</>
                    )}
                  </span>
                </div>
              )
            })}
          </div>
        ))}
        {!groups.length && <p className="text-caption text-fg-muted py-1 px-2">Tidak ada yang cocok.</p>}
      </div>
      {!inline && (
        <p className="text-caption text-fg-muted flex justify-between flex-wrap gap-2">
          <span className="inline whitespace-nowrap coarse:hidden">Panah pindah, Spasi pilih, Esc tutup</span>
          <span>Langsung berlaku</span>
        </p>
      )}
    </div>
  )
}
