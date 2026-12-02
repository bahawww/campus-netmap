import { useRef, useEffect, useState } from 'react'
import { useDataStore } from '../../dataStore'
import { duplicates, planNumbering, readingOrder } from '../../autoNumber'
import { useAutoNumberOpen } from '../../autoNumberActions'
import { center, open, type Pt } from '../../geo'
import { err, hint, input, label as labelCls, section, sectionBody, summary } from '../../ui'
import { Button } from '../ui/Button'
import { Segmented } from '../ui/Segmented'
import { type EditorCtx } from './ctx'

type Target = 'code' | 'name'
type Order = 'pos' | 'pick'
const PREVIEW = 8
const TOKENS = '{n} {nn} {nnn} {l} {lantai} {gedung}'
const ONLY_DIGITS = /^\d+$/

interface Item { id: string; c: Pt; old: string }

export function AutoNumber({ ctx }: { ctx: EditorCtx }) {
  const { sel, devs, selectedIds, floors, level, building, rooms } = ctx
  const renameMany = useDataStore((s) => s.renameMany)
  const ref = useRef<HTMLDetailsElement>(null)
  const want = useAutoNumberOpen((s) => s.want)
  const [target, setTarget] = useState<Target>('code')
  const [pat, setPat] = useState<string | null>(null) // null = pola default untuk target
  const [start, setStart] = useState('1')
  const [step, setStep] = useState('1')
  const [order, setOrder] = useState<Order>('pos')

  useEffect(() => {
    if (!want) return
    const el = ref.current
    if (el) {
      el.open = true
      // dibuka dari menu/palette: bagian ini di ujung bawah inspektor, jadi bawa ke layar dan fokuskan polanya
      requestAnimationFrame(() => { el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); el.querySelector<HTMLInputElement>('input[type=text], input:not([type])')?.focus({ preventScroll: true }) })
    }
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
  const okNums = ONLY_DIGITS.test(start) && ONLY_DIGITS.test(step) && Number(step) >= 1
  const floorName = floors.find((f) => f.level === level)?.name ?? ''
  const plan = okNums && pattern.trim() && ordered.length
    ? planNumbering(ordered, { pattern, start: Number(start), step: Number(step), ctx: { level, floor: floorName, building: building.name } })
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
    <details ref={ref} className={section}>
      <summary className={summary}>Penomoran otomatis</summary>
      <div className={sectionBody}>
        {hasRooms
          ? <Segmented label="Target" value={eff} onChange={setTarget2} block options={[{ value: 'code', label: 'Kode ruangan' }, { value: 'name', label: 'Nama' }]} />
          : <p className={hint}>Perangkat hanya bisa diberi nama.</p>}
        <label className={labelCls}>
          Pola
          <input className={input} value={pattern} onChange={(e) => setPat(e.target.value)} aria-describedby="an-token" />
        </label>
        <p id="an-token" className={hint}>Token: {TOKENS}</p>
        <div className="grid grid-cols-2 gap-x-2">
          <label className={labelCls}>
            Mulai
            <input className={input} type="number" min={0} value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className={labelCls}>
            Langkah
            <input className={input} type="number" min={1} value={step} onChange={(e) => setStep(e.target.value)} />
          </label>
        </div>
        <Segmented label="Urutan" value={order} onChange={setOrder} block options={[{ value: 'pos', label: 'Posisi di denah' }, { value: 'pick', label: 'Urutan pilih' }]} />
        {!okNums && <p className={err}>Mulai bilangan bulat ≥ 0, langkah bilangan bulat ≥ 1.</p>}
        {lockedN > 0 && <p className={hint}>{lockedN} ruangan terkunci dilewati.</p>}
        {eff === 'code' && selDevs.length > 0 && <p className={hint}>Perangkat tidak punya kode; hanya ruangan yang diberi nomor.</p>}
        {items.length === 0 && <p className={hint}>Tidak ada objek yang bisa diberi nomor.</p>}
        {plan.length > 0 && (
          <table className="my-2 w-full text-caption">
            <thead>
              <tr className="text-left text-(--color-muted)">
                <th className="font-title py-1 font-normal">Lama</th>
                <th className="font-title py-1 font-normal">Baru</th>
              </tr>
            </thead>
            <tbody>
              {plan.slice(0, PREVIEW).map((p) => (
                <tr key={p.id} className={dup.includes(p.next) ? 'text-(--color-warning)' : 'text-(--color-fg)'}>
                  <td className="py-0.5">{byId.get(p.id)?.old || '—'}</td>
                  <td className="py-0.5 font-title">{p.next}</td>
                </tr>
              ))}
              {plan.length > PREVIEW && <tr><td colSpan={2} className="py-0.5 text-(--color-muted)">+{plan.length - PREVIEW} lagi</td></tr>}
            </tbody>
          </table>
        )}
        {dup.length > 0 && <p className="text-caption text-(--color-warning)">Bentrok dengan nilai yang sudah ada atau sesama dalam rencana: {dup.join(', ')}.</p>}
        <Button variant="primary" size="md" disabled={changed.length === 0} onClick={apply}>Terapkan ke {changed.length} objek</Button>
      </div>
    </details>
  )
}
