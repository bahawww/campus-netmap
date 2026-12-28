// Dialog impor massal perangkat dan kabel dari CSV dengan validasi dry-run sebelum disimpan ke Yjs.
import { useMemo, useState, type ChangeEvent } from 'react'
import { Upload, X } from '../icons'
import { BottomSheet, Button, Dialog, EmptyState, IconButton, Notice, SegmentedControl, SegmentedControlItem, StatusDot } from '../ui'
import { EmptyFigure } from './EmptyFigure'
import { isIPv4, isMac } from '../checks'
import { useDataStore, type Data } from '../dataStore'
import { floorShape, type Pt } from '../geo'
import { toast } from '../toast'
import type { DeviceProps, DeviceType, LinkKind } from '../types'
import { interiorPoint } from '../screens/DeviceForm'
import { EXT_TYPE_VALS } from '../screens/devicesModel'
import { cn } from '../ui/cn'

type CsvRow = Record<string, string>

// Parser CSV RFC 4180 sederhana (mendukung kutip ganda, escape "", CRLF/LF, dan BOM UTF-8)
export function parseCsv(text: string): CsvRow[] {
  const src = text.replace(/^\ufeff/, '')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quote = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quote) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quote = false
      else cell += ch
      continue
    }
    if (ch === '"') quote = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\r' && src[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++ }
    else if (ch === '\n' || ch === '\r') { row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row) }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''))
  if (nonEmpty.length < 2) return []
  const headers = nonEmpty[0].map((h) => h.trim().toLowerCase())
  return nonEmpty.slice(1).map((r) => {
    const obj: CsvRow = {}
    headers.forEach((h, idx) => { if (h) obj[h] = (r[idx] ?? '').trim() })
    return obj
  })
}

export interface ValidatedDeviceRow {
  rowNum: number
  name: string
  type: string
  ip: string
  mac: string
  model: string
  buildingId: string
  buildingLabel: string
  level: number
  room: string
  ports?: number
  poeBudgetW?: number
  poeDrawW?: number
  rack?: string
  uPos?: number
  uHeight?: number
  errors: string[]
  warnings: string[]
}

export interface ValidatedLinkRow {
  rowNum: number
  a: string
  b: string
  kind: LinkKind
  portA?: string
  portB?: string
  label?: string
  errors: string[]
  warnings: string[]
}

const VALID_TYPES = new Set<string>(EXT_TYPE_VALS)
const LINK_KINDS = new Set<string>(['utp', 'fiber', 'wireless'])

const parseNumOpt = (s: string, min: number, max: number, label: string, integer: boolean, errors: string[]): number | undefined => {
  if (!s) return undefined
  const n = Number(s)
  if (!Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || n > max) {
    errors.push(`${label} tidak valid (${min}-${max})`)
    return undefined
  }
  return n
}

export function validateDeviceCsv(rawRows: readonly CsvRow[], data: Data): ValidatedDeviceRow[] {
  const existingIps = new Map<string, string>()
  const existingNames = new Set<string>()
  for (const f of data.devices.features) {
    if (f.properties.ip?.trim()) existingIps.set(f.properties.ip.trim(), f.properties.name)
    existingNames.add(f.properties.name.trim().toLowerCase())
  }
  const seenIps = new Set<string>()
  const seenNames = new Set<string>()

  return rawRows.map((r, i) => {
    const errors: string[] = []
    const warnings: string[] = []
    const name = r.name ?? r.nama ?? ''
    const typeRaw = (r.type ?? r.jenis ?? 'switch').toLowerCase()
    const ip = r.ip ?? ''
    const mac = r.mac ?? ''
    const model = r.model ?? ''
    const bRaw = r.building ?? r.gedung ?? ''
    const fRaw = r.floor ?? r.lantai ?? ''
    const rmRaw = r.room ?? r.ruang ?? ''

    if (!name) errors.push('Nama wajib diisi')
    else {
      const low = name.toLowerCase()
      if (existingNames.has(low) || seenNames.has(low)) errors.push(`Nama "${name}" sudah dipakai`)
      seenNames.add(low)
    }

    if (!VALID_TYPES.has(typeRaw)) errors.push(`Jenis "${typeRaw}" tidak dikenal`)

    if (!ip) errors.push('IP wajib diisi')
    else if (!isIPv4(ip)) errors.push(`Format IP "${ip}" tidak valid`)
    else if (existingIps.has(ip)) errors.push(`IP dipakai ${existingIps.get(ip)}`)
    else if (seenIps.has(ip)) errors.push(`IP duplikat dalam CSV`)
    else seenIps.add(ip)

    if (mac && !isMac(mac)) errors.push(`Format MAC "${mac}" tidak valid`)

    const bld = data.buildings.find((b) => b.id.toLowerCase() === bRaw.toLowerCase() || b.name.trim().toLowerCase() === bRaw.toLowerCase())
    let level = 0
    if (!bld) {
      errors.push(bRaw ? `Gedung "${bRaw}" tidak ditemukan` : 'Gedung wajib diisi')
    } else {
      const fl = fRaw
        ? bld.floors.find((f) => String(f.level) === fRaw || f.name.trim().toLowerCase() === fRaw.toLowerCase())
        : undefined
      if (fl) level = fl.level
      else {
        level = bld.floors[0]?.level ?? 0
        if (fRaw) warnings.push(`Lantai "${fRaw}" tidak ditemukan, memakai ${bld.floors[0]?.name ?? level}`)
      }
    }

    let room = rmRaw
    if (bld && rmRaw) {
      const match = data.rooms.features.find((f) =>
        f.properties.building === bld.id &&
        f.properties.level === level &&
        (f.properties.name.trim().toLowerCase() === rmRaw.toLowerCase() ||
          (f.properties.code ?? '').trim().toLowerCase() === rmRaw.toLowerCase() ||
          f.properties.id === rmRaw),
      )
      if (match) room = match.properties.name || rmRaw
      else warnings.push(`Ruang "${rmRaw}" tidak ada di lantai ini`)
    }

    const ports = parseNumOpt(r.ports ?? '', 0, 512, 'ports', true, errors)
    const poeBudgetW = parseNumOpt(r.poebudgetw ?? '', 0, 2000, 'poeBudgetW', false, errors)
    const poeDrawW = parseNumOpt(r.poedraww ?? '', 0, 100, 'poeDrawW', false, errors)
    const uPos = parseNumOpt(r.upos ?? '', 1, 52, 'uPos', true, errors)
    const uHeight = parseNumOpt(r.uheight ?? '', 1, 10, 'uHeight', true, errors)

    return {
      rowNum: i + 2,
      name,
      type: typeRaw,
      ip,
      mac,
      model,
      buildingId: bld?.id ?? '',
      buildingLabel: bld?.name.trim() ?? bRaw,
      level,
      room,
      ports,
      poeBudgetW,
      poeDrawW,
      rack: r.rack || undefined,
      uPos,
      uHeight,
      errors,
      warnings,
    }
  })
}

export function validateLinkCsv(rawRows: readonly CsvRow[], data: Data, validDevices: readonly ValidatedDeviceRow[]): ValidatedLinkRow[] {
  const known = new Set<string>()
  for (const f of data.devices.features) {
    known.add(f.properties.id.toLowerCase())
    known.add(f.properties.name.trim().toLowerCase())
  }
  for (const d of validDevices) if (d.errors.length === 0) known.add(d.name.trim().toLowerCase())
  const pair = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`)
  const existingLinks = new Set(data.links.map((l) => pair(l.a.toLowerCase(), l.b.toLowerCase())))

  return rawRows.map((r, i) => {
    const errors: string[] = []
    const warnings: string[] = []
    const a = r.a ?? r.from ?? r.dari ?? ''
    const b = r.b ?? r.to ?? r.ke ?? ''
    const kindRaw = (r.kind ?? r.jenis ?? 'utp').toLowerCase()
    const kind: LinkKind = LINK_KINDS.has(kindRaw) ? (kindRaw as LinkKind) : 'utp'
    if (!LINK_KINDS.has(kindRaw) && kindRaw) warnings.push(`Jenis kabel "${kindRaw}" diganti menjadi utp`)
    if (!a || !b) errors.push('Kolom a dan b wajib diisi')
    else if (a.toLowerCase() === b.toLowerCase()) errors.push('Ujung kabel sama')
    else {
      if (!known.has(a.toLowerCase())) errors.push(`Perangkat "${a}" tidak ditemukan`)
      if (!known.has(b.toLowerCase())) errors.push(`Perangkat "${b}" tidak ditemukan`)
      if (existingLinks.has(pair(a.toLowerCase(), b.toLowerCase()))) warnings.push('Kabel mungkin sudah ada')
    }
    return {
      rowNum: i + 2,
      a,
      b,
      kind,
      portA: r.porta || undefined,
      portB: r.portb || undefined,
      label: r.label || undefined,
      errors,
      warnings,
    }
  })
}

const DEV_PLACEHOLDER = 'name,type,ip,mac,model,building,floor,room,ports,poeBudgetW,poeDrawW,rack,uPos,uHeight'
const LINK_PLACEHOLDER = 'a,b,kind,portA,portB,label'

export function CsvImportDialog({ isOpen, onClose, phone }: { isOpen: boolean; onClose: () => void; phone: boolean }) {
  const data = useDataStore((s) => s.data)
  const [tab, setTab] = useState<'devices' | 'links'>('devices')
  const [devText, setDevText] = useState('')
  const [linkText, setLinkText] = useState('')

  const devRows = useMemo(() => (data && devText.trim() ? validateDeviceCsv(parseCsv(devText), data) : []), [data, devText])
  const linkRows = useMemo(() => (data && linkText.trim() ? validateLinkCsv(parseCsv(linkText), data, devRows) : []), [data, linkText, devRows])

  const readyDevs = devRows.filter((r) => r.errors.length === 0)
  const readyLinks = linkRows.filter((r) => r.errors.length === 0)
  const devErrs = devRows.filter((r) => r.errors.length > 0).length
  const devWarns = devRows.filter((r) => r.errors.length === 0 && r.warnings.length > 0).length
  const linkErrs = linkRows.filter((r) => r.errors.length > 0).length

  const readFile = (target: 'devices' | 'links') => (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    void file.text().then((txt) => {
      if (target === 'devices') setDevText(txt)
      else setLinkText(txt)
    })
    e.target.value = ''
  }

  const commit = () => {
    if (!data || (readyDevs.length === 0 && readyLinks.length === 0)) return
    const store = useDataStore.getState()
    const createdByName = new Map<string, string>()
    let placed = 0
    let skipped = 0

    // Kelompokkan perangkat valid per gedung+lantai agar addDevices tetap ringkas
    const groups = new Map<string, ValidatedDeviceRow[]>()
    for (const r of readyDevs) {
      const k = `${r.buildingId}|${r.level}`
      groups.set(k, [...(groups.get(k) ?? []), r])
    }
    for (const rows of groups.values()) {
      const first = rows[0]
      const bld = data.buildings.find((b) => b.id === first.buildingId)
      if (!bld) { skipped += rows.length; continue }
      const shape = floorShape(bld, first.level)
      const items: { row: ValidatedDeviceRow; pt: Pt }[] = []
      for (const r of rows) {
        const room = r.room
          ? data.rooms.features.find((f) => f.properties.building === bld.id && f.properties.level === first.level && (f.properties.name === r.room || f.properties.code === r.room || f.properties.id === r.room))
          : undefined
        const ring = (room ? room.geometry.coordinates[0] : shape.outline) as Pt[]
        const pt = interiorPoint(ring, shape)
        if (!pt) { skipped++; continue }
        items.push({ row: r, pt })
      }
      if (!items.length) continue
      const ids = store.addDevices(first.buildingId, first.level, items.map(({ row, pt }) => ({
        type: row.type as DeviceType,
        pt,
        name: row.name,
        ip: row.ip,
        ...(row.room ? { room: row.room } : {}),
      })))
      items.forEach(({ row }, idx) => {
        const nid = ids[idx]
        if (!nid) { skipped++; return }
        placed++
        createdByName.set(row.name.trim().toLowerCase(), nid)
        const patch: Partial<DeviceProps> = {
          model: row.model || undefined,
          mac: row.mac || undefined,
          ports: row.ports,
          poeBudgetW: row.poeBudgetW,
          poeDrawW: row.poeDrawW,
          rack: row.rack,
          uPos: row.uPos,
          uHeight: row.uHeight,
        }
        store.updateDevice(nid, patch)
      })
    }

    let addedLinks = 0
    if (readyLinks.length > 0) {
      const resolveId = (val: string): string | null => {
        const low = val.trim().toLowerCase()
        const ex = data.devices.features.find((f) => f.properties.id.toLowerCase() === low || f.properties.name.trim().toLowerCase() === low)
        return ex?.properties.id ?? createdByName.get(low) ?? null
      }
      const newLinks = readyLinks.flatMap((l) => {
        const a = resolveId(l.a)
        const b = resolveId(l.b)
        return a && b && a !== b ? [{ a, b, kind: l.kind, portA: l.portA, portB: l.portB, label: l.label }] : []
      })
      if (newLinks.length) {
        const ids = store.addLinks(newLinks.map(({ label: _label, ...rest }) => rest))
        addedLinks = ids.length
        ids.forEach((id, idx) => {
          const lbl = newLinks[idx]?.label
          if (lbl) store.updateLink(id, { label: lbl })
        })
      }
    }

    const parts = []
    if (placed) parts.push(`${placed} perangkat`)
    if (addedLinks) parts.push(`${addedLinks} kabel`)
    if (skipped) parts.push(`${skipped} dilewati`)
    toast.success(`Impor selesai: ${parts.join(', ') || 'tidak ada perubahan'}`)
    setDevText('')
    setLinkText('')
    onClose()
  }

  const title = 'Impor CSV perangkat dan kabel'
  const body = (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl label="Jenis data CSV" size="sm" value={tab} onChange={(v) => setTab(v as 'devices' | 'links')}>
          <SegmentedControlItem value="devices" label="Perangkat" count={devRows.length || undefined} />
          <SegmentedControlItem value="links" label="Kabel (opsional)" count={linkRows.length || undefined} />
        </SegmentedControl>
        <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-pill border border-line-strong bg-surface px-3 text-caption font-emphasis text-fg hover:bg-surface-subtle coarse:h-11">
          <Upload aria-hidden="true" size={16} className="shrink-0" />
          <span>Pilih berkas CSV</span>
          <input type="file" accept=".csv,text/csv" onChange={readFile(tab)} className="sr-only" />
        </label>
      </div>

      {tab === 'devices' ? (
        <textarea
          aria-label="CSV perangkat"
          rows={5}
          value={devText}
          onChange={(e) => setDevText(e.target.value)}
          placeholder={DEV_PLACEHOLDER}
          className="w-full rounded-inset border border-line-strong bg-canvas px-3 py-2 text-caption text-fg tabular-nums placeholder:text-fg-muted focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive"
        />
      ) : (
        <textarea
          aria-label="CSV kabel"
          rows={5}
          value={linkText}
          onChange={(e) => setLinkText(e.target.value)}
          placeholder={LINK_PLACEHOLDER}
          className="w-full rounded-inset border border-line-strong bg-canvas px-3 py-2 text-caption text-fg tabular-nums placeholder:text-fg-muted focus-visible:border-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive"
        />
      )}

      {(devRows.length > 0 || linkRows.length > 0) && (
        <Notice
          status={devErrs > 0 || linkErrs > 0 ? 'warning' : 'info'}
          title={`Pratinjau validasi: ${readyDevs.length} perangkat siap, ${readyLinks.length} kabel siap`}
          description={[
            devErrs > 0 ? `${devErrs} baris perangkat galat (tidak diimpor)` : '',
            devWarns > 0 ? `${devWarns} peringatan` : '',
            linkErrs > 0 ? `${linkErrs} baris kabel galat` : '',
          ].filter(Boolean).join(', ') || 'Semua baris valid dan siap disimpan ke peta.'}
        />
      )}

      <div className="min-h-0 flex-1 overflow-y-auto rounded-panel border border-line bg-surface">
        {tab === 'devices' ? (
          devRows.length === 0 ? (
            <EmptyState
              isCompact
              icon={<EmptyFigure name="Drawer" label="Drawer: belum ada data CSV" />}
              title="Belum ada baris CSV perangkat"
              description="Tempel CSV atau pilih berkas untuk memvalidasi dan mengimpor banyak perangkat sekaligus. Kolom: name, type, ip, mac, model, building, floor, room, ports, poeBudgetW, poeDrawW, rack, uPos, uHeight."
            />
          ) : (
            <ul aria-label="Pratinjau perangkat CSV" className="divide-y divide-line">
              {devRows.map((r) => {
                const variant = r.errors.length ? 'error' : r.warnings.length ? 'warning' : 'success'
                const label = r.errors.length ? 'Galat' : r.warnings.length ? 'Peringatan' : 'Siap'
                return (
                  <li key={r.rowNum} className="flex flex-col gap-1 px-4 py-3 text-caption">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusDot variant={variant} label={label} />
                      <span className="font-emphasis text-fg tabular-nums">#{r.rowNum}</span>
                      <span className="font-emphasis text-fg">{r.name || '(tanpa nama)'}</span>
                      <span className="text-fg-muted">{r.type}</span>
                      <span className="tabular-nums text-fg-muted">{r.ip || '-'}</span>
                      <span className="text-fg-muted">{[r.buildingLabel, r.room].filter(Boolean).join(', ')}</span>
                    </div>
                    {r.errors.length > 0 && <p className="text-status-danger">{r.errors.join(', ')}</p>}
                    {r.warnings.length > 0 && <p className="text-status-warn">{r.warnings.join(', ')}</p>}
                  </li>
                )
              })}
            </ul>
          )
        ) : linkRows.length === 0 ? (
          <EmptyState
            isCompact
            icon={<EmptyFigure name="Plug" label="Plug: belum ada data kabel CSV" />}
            title="Belum ada baris CSV kabel"
            description="Opsional: tempel CSV kabel untuk menyambungkan tautan antarperangkat otomatis. Kolom: a, b, kind, portA, portB, label (ID atau nama perangkat)."
          />
        ) : (
          <ul aria-label="Pratinjau kabel CSV" className="divide-y divide-line">
            {linkRows.map((r) => {
              const variant = r.errors.length ? 'error' : r.warnings.length ? 'warning' : 'success'
              const label = r.errors.length ? 'Galat' : r.warnings.length ? 'Peringatan' : 'Siap'
              return (
                <li key={r.rowNum} className="flex flex-col gap-1 px-4 py-3 text-caption">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusDot variant={variant} label={label} />
                    <span className="font-emphasis text-fg tabular-nums">#{r.rowNum}</span>
                    <span className="font-emphasis text-fg">{r.a} ke {r.b}</span>
                    <span className="text-fg-muted">{r.kind}</span>
                    {(r.portA || r.portB) && <span className="text-fg-muted tabular-nums">{r.portA || '?'} / {r.portB || '?'}</span>}
                  </div>
                  {r.errors.length > 0 && <p className="text-status-danger">{r.errors.join(', ')}</p>}
                  {r.warnings.length > 0 && <p className="text-status-warn">{r.warnings.join(', ')}</p>}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <div className={cn('flex items-center justify-end gap-2 pt-2', phone && 'flex-col-reverse items-stretch')}>
        <Button size="md" variant="secondary" label="Batal" onClick={onClose} />
        <Button
          size="md"
          variant="primary"
          label={`Impor ${readyDevs.length} perangkat${readyLinks.length ? `, ${readyLinks.length} kabel` : ''}`}
          isDisabled={!data || (readyDevs.length === 0 && readyLinks.length === 0)}
          onClick={commit}
        />
      </div>
    </div>
  )

  if (phone) {
    return (
      <BottomSheet label={title} isOpen={isOpen} onOpenChange={(o) => { if (!o) onClose() }} height="92svh">
        <div className="flex min-h-full flex-col gap-4">
          <div className="-mx-4 flex items-center gap-2 px-2 pb-3 rule-b">
            <IconButton size="md" variant="ghost" label="Tutup" icon={<X aria-hidden="true" size={20} />} onClick={onClose} />
            <h2 className="text-body font-emphasis text-fg">{title}</h2>
          </div>
          {body}
        </div>
      </BottomSheet>
    )
  }

  return (
    <Dialog label={title} isOpen={isOpen} onOpenChange={(o) => { if (!o) onClose() }} width={800} maxHeight={typeof window === 'undefined' ? undefined : window.innerHeight - 64}>
      <div className="flex min-h-0 flex-col p-6">
        <div className="flex items-start justify-between gap-4 pb-4 rule-b">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 className="text-heading text-fg">{title}</h2>
            <p className="text-caption text-fg-muted">Periksa hasil validasi dry-run sebelum menyimpan ke peta kampus.</p>
          </div>
          <IconButton size="md" variant="ghost" label="Tutup" icon={<X aria-hidden="true" size={20} />} onClick={onClose} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col pt-4">{body}</div>
      </div>
    </Dialog>
  )
}
