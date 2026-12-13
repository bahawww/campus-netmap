import { useRef, useEffect, useState } from 'react'
import { TextInput } from '@astryxdesign/core/TextInput'
import { useDataStore } from '../../dataStore'
import { duplicates, planNumbering, readingOrder } from '../../autoNumber'
import { useAutoNumberOpen } from '../../autoNumberActions'
import { center, open, type Pt } from '../../geo'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../../styles/app.stylex'
import { fw, t } from '../../styles/ui'
import { kit } from '../../styles/kit'
import { Button } from '@astryxdesign/core/Button'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { type EditorCtx } from './ctx'
import { NumScrub, PropRow } from './kit'

type Target = 'code' | 'name'
type Order = 'pos' | 'pick'
const PREVIEW = 8
const TOKENS = '{n} {nn} {nnn} {l} {lantai} {gedung}'

interface Item { id: string; c: Pt; old: string }

// Isi bagian "Penomoran otomatis"; lipatan + lazy-load di Properti multi (MultiProps)
export default function AutoNumber({ ctx }: { ctx: EditorCtx }) {
  const { sel, devs, selectedIds, floors, level, building, rooms } = ctx
  const renameMany = useDataStore((s) => s.renameMany)
  const ref = useRef<HTMLDivElement>(null)
  const want = useAutoNumberOpen((s) => s.want)
  const [target, setTarget] = useState<Target>('code')
  const [pat, setPat] = useState<string | null>(null) // null = pola default untuk target
  const [start, setStart] = useState(1)
  const [step, setStep] = useState(1)
  const [order, setOrder] = useState<Order>('pos')

  useEffect(() => {
    if (!want) return
    const el = ref.current
    // dibuka dari menu/palette: bagian ini di ujung bawah Properti, jadi bawa ke layar dan fokuskan polanya
    if (el) requestAnimationFrame(() => { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); el.querySelector('input')?.focus({ preventScroll: true }) })
    useAutoNumberOpen.getState().clear()
  }, [want])

  // Ruangan tanpa kode tidak ada: kalau tak ada ruangan terpilih, perangkat hanya bisa diberi nama
  const plain = sel.filter((f) => f.properties.kind !== 'stair')
  const hasRooms = plain.some((f) => !f.properties.locked)
  const lockedN = plain.filter((f) => f.properties.locked).length
  const eff: Target = hasRooms ? target : 'name'
  const selDevs = devs.filter((f) => selectedIds.includes(f.properties.id))
  const allAp = !hasRooms && selDevs.length > 0 && selDevs.every((f) => f.properties.type === 'ap')
  const defPat = eff === 'code' ? '{gedung}.{l}{nn}' : allAp ? 'AP-{l}-{nn}' : 'Ruang {n}'
  const pattern = pat ?? defPat

  const items: Item[] = [
    ...(hasRooms ? plain.filter((f) => !f.properties.locked).map((f) => ({
      id: f.properties.id,
      c: center(open(f.geometry.coordinates[0])),
      old: eff === 'code' ? (f.properties.code ?? '') : f.properties.name,
    })) : []),
    ...(eff === 'name' ? selDevs.map((f) => ({ id: f.properties.id, c: f.geometry.coordinates as Pt, old: f.properties.name })) : []),
  ]
  const byId = new Map(items.map((i) => [i.id, i]))
  const ordered = order === 'pos' ? readingOrder(items) : selectedIds.filter((id) => byId.has(id))
  const floorName = floors.find((f) => f.level === level)?.name ?? ''
  const plan = pattern.trim() && ordered.length
    ? planNumbering(ordered, { pattern, start, step, ctx: { level, floor: floorName, building: building.name } })
    : []
  const changed = plan.filter((p) => p.next !== byId.get(p.id)?.old)

  // Nilai yang sudah dipakai objek lain di lantai ini (objek yang sedang diberi nomor tidak dihitung)
  const planIds = new Set(plan.map((p) => p.id))
  const pairs: [string, string][] = eff === 'code'
    ? rooms.map((f) => [f.properties.id, f.properties.code ?? ''])
    : [...rooms.map((f) => [f.properties.id, f.properties.name] as [string, string]), ...devs.map((f) => [f.properties.id, f.properties.name] as [string, string])]
  const others = pairs.filter(([id, v]) => v && !planIds.has(id)).map(([, v]) => v)
  const dup = [...duplicates(plan, others)]

  const setTarget2 = (t: Target) => { setTarget(t); setPat(null) }
  const apply = () => renameMany(changed.map((p) => ({ id: p.id, field: eff, value: p.next })))

  return (
    <div ref={ref} {...stylex.props(s.root)}>
        {hasRooms
          ? <SegmentedControl label="Target" value={eff} onChange={(v) => setTarget2(v as typeof eff)} size="sm" layout="fill"><SegmentedControlItem value="code" label="Kode ruangan" xstyle={s.touch} /><SegmentedControlItem value="name" label="Nama" xstyle={s.touch} /></SegmentedControl>
          : <p {...stylex.props(kit.hint)}>Perangkat hanya bisa diberi nama.</p>}
        <TextInput label="Pola" size="sm" value={pattern} onChange={setPat} description={`Token: ${TOKENS}`} />
        <PropRow label="Mulai"><NumScrub label="" ariaLabel="Mulai" value={start} min={0} onCommit={(v) => setStart(Math.round(v))} /></PropRow>
        <PropRow label="Langkah"><NumScrub label="" ariaLabel="Langkah" value={step} min={1} onCommit={(v) => setStep(Math.round(v))} /></PropRow>
        <SegmentedControl label="Urutan" value={order} onChange={(v) => setOrder(v as typeof order)} size="sm" layout="fill"><SegmentedControlItem value="pos" label="Posisi di denah" xstyle={s.touch} /><SegmentedControlItem value="pick" label="Urutan pilih" xstyle={s.touch} /></SegmentedControl>
        {lockedN > 0 && <p {...stylex.props(kit.hint)}>{lockedN} ruangan terkunci dilewati.</p>}
        {eff === 'code' && selDevs.length > 0 && <p {...stylex.props(kit.hint)}>Perangkat tidak punya kode; hanya ruangan yang diberi nomor.</p>}
        {items.length === 0 && <p {...stylex.props(kit.hint)}>Tidak ada objek yang bisa diberi nomor.</p>}
        {plan.length > 0 && (
          <table {...stylex.props(s.table, t.caption)}>
            <thead>
              <tr {...stylex.props(s.headRow)}>
                <th {...stylex.props(s.th, fw.title)}>Lama</th>
                <th {...stylex.props(s.th, fw.title)}>Baru</th>
              </tr>
            </thead>
            <tbody>
              {plan.slice(0, PREVIEW).map((p) => (
                <tr key={p.id} {...stylex.props(dup.includes(p.next) ? s.warn : s.fg)}>
                  <td {...stylex.props(s.td)}>{byId.get(p.id)?.old || '—'}</td>
                  <td {...stylex.props(s.td, fw.title)}>{p.next}</td>
                </tr>
              ))}
              {plan.length > PREVIEW && <tr><td colSpan={2} {...stylex.props(s.td, s.muted)}>+{plan.length - PREVIEW} lagi</td></tr>}
            </tbody>
          </table>
        )}
        {dup.length > 0 && <p {...stylex.props(t.caption, s.warn)}>Bentrok dengan nilai yang sudah ada atau sesama dalam rencana: {dup.join(', ')}.</p>}
        <Button xstyle={s.touch} label={`Terapkan ke ${changed.length} objek`} variant="primary" size="sm" isDisabled={changed.length === 0} onClick={apply} />
    </div>
  )
}

const s = stylex.create({
  root: { display: 'flex', flexDirection: 'column', gap: '0.375rem' },
  touch: { minHeight: { default: null, [bp.coarse]: '2.75rem' } },
  table: { marginBlock: '0.5rem', width: '100%' },
  headRow: { textAlign: 'left', color: c.muted },
  th: { paddingBlock: '0.25rem' },
  td: { paddingBlock: '0.125rem' },
  warn: { color: c.warning },
  fg: { color: c.fg },
  muted: { color: c.muted },
})
