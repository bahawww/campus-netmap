'use client'

import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'

type C = ComponentType<Record<string, unknown>>
interface PaletteCtx { setSearch: (q: string) => void; searchResults: unknown; isBusy: boolean; selectableItems: unknown[]; highlightedIndex: number; setHighlightedIndex: (i: number) => void }
// Bentuk bersama Astryx dan src/ui: satu berkas skenario, dua kit (itulah ujian "API kompatibel").
export interface Kit {
  Button: C; Popover: C; DropdownMenu: C; BottomSheet: C; Tooltip: C
  LayerProvider: C; useToast: () => (o: Record<string, unknown>) => () => void
  CommandPalette: C; CommandPaletteFooter: C; CommandPaletteInput: C; useCommandPaletteContext: () => PaletteCtx | null
}

const Frame = ({ children }: { children: ReactNode }) => <div className="relative min-h-dvh bg-bg font-sans text-body text-fg">{children}</div>

const lines = (n: number) => Array.from({ length: n }, (_, i) => <div key={i} className="py-1 text-caption text-muted">Baris isi {i + 1}: Gedung Rektorat lantai {i + 1}</div>)

function PopoverCase({ kit, align, width, nonmodal }: { kit: Kit; align: 'start' | 'end'; width: number | string; nonmodal?: boolean }) {
  const { Popover, Button } = kit
  const [open, setOpen] = useState(false)
  const extra = nonmodal ? { isModal: false, hasCloseButton: false, hasAutoFocus: false, isOpen: open, onOpenChange: setOpen } : {}
  return (
    <div className={`absolute top-14 ${align === 'end' ? 'right-6' : 'left-6'}`}>
      <Popover label="Periksa denah" placement="below" alignment={align} width={width} content={<div className="flex flex-col gap-1">{lines(4)}<Button size="sm" variant="secondary" label="Aksi" /></div>} {...extra}>
        <Button size="sm" variant="ghost" label="Buka popover" />
      </Popover>
    </div>
  )
}

function MenuCase({ kit, align }: { kit: Kit; align: 'start' | 'end' }) {
  const { DropdownMenu } = kit
  const [picked, setPicked] = useState('nama')
  return (
    <div className={`absolute top-14 ${align === 'end' ? 'right-6' : 'left-6'}`}>
      <DropdownMenu
        button={{ size: 'sm', variant: 'ghost', label: 'Urut: Nama' }}
        hasChevron
        alignment={align}
        items={[
          { id: 'nama', label: 'Nama', endContent: picked === 'nama' ? <span aria-label="dipakai">✓</span> : undefined, onClick: () => setPicked('nama') },
          { id: 'status', label: 'Status', endContent: picked === 'status' ? <span aria-label="dipakai">✓</span> : undefined, onClick: () => setPicked('status') },
          { id: 'mati', label: 'Tidak aktif', isDisabled: true, onClick: () => undefined },
          { type: 'divider' },
          { id: 'asc', label: 'Naik', onClick: () => undefined },
          { id: 'desc', label: 'Turun', onClick: () => undefined },
        ]}
      />
    </div>
  )
}

function ToastCase({ kit, phone }: { kit: Kit; phone?: boolean }) {
  const { LayerProvider, useToast, Button } = kit
  const Inner = () => {
    const show = useToast()
    const fired = useRef(false)
    useEffect(() => {
      if (fired.current) return
      fired.current = true
      show({ body: 'Perangkat AP-12 kembali normal', type: 'info', isAutoHide: false })
      show({ body: 'Gagal menyimpan denah', type: 'info', isAutoHide: false, endContent: <Button label="Coba lagi" variant="ghost" size={phone ? 'md' : 'sm'} /> })
      show({ body: 'Alarm kritis di Gedung Rektorat lantai 3', type: 'info', isAutoHide: false })
      show({ body: 'Keempat: yang tertua harus tergusur', type: 'info', isAutoHide: false })
    }, [show])
    return null
  }
  return <LayerProvider toast={{ maxVisible: 3, inset: phone ? { bottom: 64 } : undefined }}><Inner /></LayerProvider>
}

function SheetCase({ kit, height }: { kit: Kit; height: string }) {
  const { BottomSheet, Button } = kit
  const [open, setOpen] = useState(false)
  return (
    <div className="p-6">
      <Button size="md" variant="secondary" label="Buka lembar" onClick={() => setOpen(true)} />
      {open && <BottomSheet isOpen onOpenChange={setOpen} label="Notifikasi" height={height}><div className="px-4 pb-4">{lines(8)}</div></BottomSheet>}
    </div>
  )
}

type PItem = { id: string; label: string; auxiliaryData?: { meta?: string } }
const ITEMS: PItem[] = [
  { id: 'a', label: 'AP-Rektorat-1', auxiliaryData: { meta: 'Gedung Rektorat, lantai 1' } },
  { id: 'b', label: 'Switch Inti A', auxiliaryData: { meta: 'Gedung Rektorat, ruang server' } },
  { id: 'c', label: 'Ringkasan', auxiliaryData: { meta: 'Halaman' } },
  { id: 'd', label: 'Alarm aktif', auxiliaryData: { meta: 'Halaman' } },
]
const source = {
  bootstrap: () => ITEMS,
  search: (q: string) => ITEMS.filter((i) => i.label.toLowerCase().includes(q.toLowerCase())),
}

function PaletteCase({ kit }: { kit: Kit }) {
  const { CommandPalette, CommandPaletteInput, CommandPaletteFooter } = kit
  const [open, setOpen] = useState(true)
  const [picked, setPicked] = useState('')
  const [text, setText] = useState('')
  return (
    <div className="p-6 text-caption">
      Dipilih: <span data-testid="picked">{picked}</span>
      {open && (
        <CommandPalette
          isOpen
          onOpenChange={(v: boolean) => !v && setOpen(false)}
          searchSource={source}
          label="Pencarian cepat"
          width={640}
          maxHeight={480}
          input={<CommandPaletteInput label="Cari perangkat" placeholder="Cari halaman, perangkat, atau alarm" value={text} onValueChange={setText} />}
          footer={<CommandPaletteFooter><span className="text-micro text-subtle">↑↓ pilih · Enter buka · Esc tutup</span></CommandPaletteFooter>}
          renderItem={(item: PItem, sel: boolean) => <div className={`flex min-h-9 w-full items-center gap-3 ${sel ? 'text-fg' : ''}`}><span className="flex flex-col"><span className="text-body font-title">{item.label}</span><span className="text-caption text-muted">{item.auxiliaryData?.meta}</span></span></div>}
          emptySearchText={<div className="p-4 text-caption text-muted">Tidak ada hasil</div>}
          emptyBootstrapText={<div className="p-4 text-caption text-muted">Tidak ada hasil</div>}
          onValueChange={(id: string) => { setPicked(id); setOpen(false) }}
        />
      )}
    </div>
  )
}

function TooltipCase({ kit }: { kit: Kit }) {
  const { Tooltip, Button } = kit
  return <div className="p-24"><Tooltip content="Simpan perubahan (Ctrl+S)"><span><Button size="sm" variant="secondary" label="Simpan" /></span></Tooltip></div>
}

export function Scenario({ id, kit }: { id: string; kit: Kit }) {
  const body = (() => {
    switch (id) {
      case 'popover-end': return <PopoverCase kit={kit} align="end" width={340} />
      case 'popover-start': return <PopoverCase kit={kit} align="start" width={320} />
      case 'popover-nonmodal': return <PopoverCase kit={kit} align="end" width="min(22.5rem, calc(100vw - 1.5rem))" nonmodal />
      case 'menu-end': return <MenuCase kit={kit} align="end" />
      case 'menu-start': return <MenuCase kit={kit} align="start" />
      case 'tooltip': return <TooltipCase kit={kit} />
      case 'toast': return <ToastCase kit={kit} />
      case 'toast-phone': return <ToastCase kit={kit} phone />
      case 'sheet-62': return <SheetCase kit={kit} height="62dvh" />
      case 'sheet-90': return <SheetCase kit={kit} height="90dvh" />
      case 'palette': return <PaletteCase kit={kit} />
      default: return <div>skenario tidak dikenal: {id}</div>
    }
  })()
  return <Frame>{body}</Frame>
}
