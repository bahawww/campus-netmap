import { useState } from 'react'
import { AlertTriangle, ArrowRight, ChevronRight, CornerDownRight, Magnet, MoveHorizontal, Route } from '../icons'
import { useDataStore } from '../dataStore'
import { useEditorStable, wallSnap } from '../editorStore'
import { canPickMount, MOUNTS, mountOf } from '../mount'
import type { DeviceProps, DeviceType, DeviceVendor, LinkKind, WifiBand } from '../types'
import { clampTxPower, TX_POWER_MAX, TX_POWER_MIN } from '../serverFit'
import { BAND_CHANNELS } from '../rf'
import { DEVICES, LINKS, PRESETS } from './editorConsts'
import { linkMeta, linkScope } from '../links'
import { defaultPoeDrawW, poeUsage } from '../poe'
import { runAutoRoute } from '../cableRouteActions'
import { isIPv4, isMac } from '../checks'
import PortGrid from './PortGrid'
import { DeviceRackEditor } from './RackSection'
import StatusSwitch from './StatusSwitch'
import { mPerDeg } from '../geo'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'
import { Button, SegmentedControl, SegmentedControlItem, Selector, TextInput } from '../ui'
import { ActionRow, NumScrub, PropRow, SwitchRow } from './editor/kit'
import { toast } from '../toast'

import type { Doors, Devices, Link } from '../types'
import type { Data } from '../dataStore'
import { floorLabel } from '../dataUtil'
import { num, unit } from '../format'
import './mapChrome.css'

const SUMMARY = 'flex h-8 coarse:h-11 cursor-pointer list-none select-none items-center gap-2 rounded-inset px-1 -mx-1 text-caption font-emphasis text-fg-muted hover:bg-surface-subtle hover:text-fg transition-colors duration-fast ease-out marker:hidden'
const CHEV = <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-fg-subtle transition-transform duration-fast ease-out group-open:rotate-90" />
const HINT = 'text-caption leading-relaxed text-fg-muted'
const ERR = 'text-caption font-emphasis text-status-danger'

// Isi Properti objek terpilih di editor: kabel, pintu, perangkat. Kepala & aksi ada di editor/Properti.tsx, ruangan/tangga di editor/props/RoomProps.tsx.
// Isian teks yang hanya menyimpan nilai valid (autosimpan per ketukan, kolaboratif lewat Yjs). Nilai salah tetap di kotak + pesan galat, data tidak berubah.
function CheckedField({ label, name, param, placeholder, value, valid, msg, onCommit }: { label: string; name: string; param: Record<string, string>; placeholder?: string; value: string; valid: (v: string) => boolean; msg: string; onCommit: (v: string) => void }) {
  const [txt, setTxt] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) { setSeen(value); setTxt(value) } // nilai berubah dari luar (undo, kolaborator): ikuti
  const bad = !valid(txt)
  return (
    <TextInput
      label={label}
      size="sm"
      htmlName={name}
      placeholder={placeholder}
      value={txt}
      status={bad ? { type: 'error', message: msg } : undefined}
      onChange={(v) => { setTxt(v); if (valid(v)) onCommit(v) }}
      {...param}
    />
  )
}

const DEVICE_OPTIONS: { value: DeviceType; label: string }[] = [
  ...DEVICES.map((d) => ({ value: d.id, label: d.label })),
  { value: 'ups', label: 'UPS' },
  { value: 'patch', label: 'Patch panel' },
]
const VENDOR_OPTIONS: { value: string; label: string }[] = [
  { value: '', label: 'Bawaan' },
  { value: 'generic', label: 'Generik' },
  { value: 'mikrotik', label: 'MikroTik' },
  { value: 'cisco', label: 'Cisco' },
  { value: 'librenms', label: 'LibreNMS' },
]
const LINK_MODE_OPTIONS = [
  { value: '', label: 'Tidak diatur' },
  { value: 'access', label: 'Access' },
  { value: 'trunk', label: 'Trunk' },
]

function parseVlans(raw: string): { ok: true; value: number[] | undefined } | { ok: false } {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: true, value: undefined }
  const parts = trimmed.split(',').map((s) => s.trim())
  const out: number[] = []
  const seen = new Set<number>()
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return { ok: false }
    const n = Number(part)
    if (!Number.isInteger(n) || n < 1 || n > 4094) return { ok: false }
    if (!seen.has(n)) { seen.add(n); out.push(n) }
  }
  return { ok: true, value: out }
}

function VlansField({ value, onCommit }: { value: number[] | undefined; onCommit: (v: number[] | undefined) => void }) {
  const canonical = value?.length ? value.join(', ') : ''
  const [txt, setTxt] = useState(canonical)
  const [seen, setSeen] = useState(canonical)
  if (canonical !== seen) { setSeen(canonical); setTxt(canonical) }
  const parsed = parseVlans(txt)
  return (
    <TextInput
      label="VLAN"
      size="sm"
      placeholder="mis. 10, 20"
      value={txt}
      status={!parsed.ok ? { type: 'error', message: 'Daftar VLAN 1–4094 dipisah koma (mis. 10, 20)' } : undefined}
      onChange={(v) => {
        setTxt(v)
        const next = parseVlans(v)
        if (next.ok) onCommit(next.value)
      }}
    />
  )
}

const okIp = (v: string) => !v.trim() || isIPv4(v)
const okMac = (v: string) => !v.trim() || isMac(v)

const SCOPE = { floor: '', 'cross-floor': 'antar lantai', backbone: 'backbone antar gedung' } as const
function helpers(data: Data) {
  const devF = (id: string) => data.devices.features.find((f) => f.properties.id === id)
  return {
    devF,
    devName: (id: string) => devF(id)?.properties.name ?? id,
    lenOf: (l: Link) => { const a = devF(l.a), b = devF(l.b); return a && b ? linkMeta(l, a, b).meters : 0 },
    scopeOf: (l: Link) => { const a = devF(l.a), b = devF(l.b); return a && b ? linkScope(a, b) : 'floor' },
    floorLabel: (f: { properties: { building: string; level: number } }) => floorLabel(data.buildings, f.properties),
  }
}

export function LinkInspector({ link }: { link: Link }) {
  const data = useDataStore((s) => s.data), updateLink = useDataStore((s) => s.updateLink), routeLinks = useDataStore((s) => s.routeLinks), straightenLink = useDataStore((s) => s.straightenLink)
  if (!data) return null
  const { devF, devName, lenOf, scopeOf, floorLabel } = helpers(data)
  return (
    <div className="flex flex-col gap-3">
      <Selector label="Jenis" size="sm" value={link.kind} onChange={(v) => updateLink(link.id, { kind: v as LinkKind })} options={LINKS.map((l) => ({ value: l.id, label: l.label }))} />
      <TextInput label="Label" size="sm" value={link.label ?? ''} onChange={(v) => updateLink(link.id, { label: v })} />
      <div className="grid grid-cols-2 gap-2">
        <TextInput label={`Port ${devName(link.a)}`} size="sm" value={link.portA ?? ''} placeholder="ether1" onChange={(v) => updateLink(link.id, { portA: v })} />
        <TextInput label={`Port ${devName(link.b)}`} size="sm" value={link.portB ?? ''} placeholder="ether2" onChange={(v) => updateLink(link.id, { portB: v })} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <TextInput
          label="Kecepatan (Mbps)"
          size="sm"
          type="number"
          min="1"
          max="1000000"
          step="1"
          placeholder="mis. 1000"
          value={link.speedMbps === undefined ? '' : String(link.speedMbps)}
          onChange={(v) => {
            if (v === '') return updateLink(link.id, { speedMbps: undefined })
            const n = Math.round(Number(v))
            if (Number.isInteger(n) && n >= 1 && n <= 1_000_000) updateLink(link.id, { speedMbps: n })
          }}
        />
        <Selector
          label="Mode"
          size="sm"
          value={link.mode ?? ''}
          onChange={(v) => updateLink(link.id, { mode: (v || undefined) as Link['mode'] })}
          options={LINK_MODE_OPTIONS}
        />
      </div>
      <VlansField key={`vlans-${link.id}`} value={link.vlans} onCommit={(vlans) => updateLink(link.id, { vlans })} />
      {scopeOf(link) !== 'floor' && (() => { const a = devF(link.a), b = devF(link.b), m = a && b ? linkMeta(link, a, b) : null; return m && <p className={HINT}><span className="font-emphasis text-fg">Kabel {SCOPE[scopeOf(link)]}</span>: {unit(m.flat, 'm', 1)} mendatar + {unit(m.rise, 'm', 1)} vertikal ({scopeOf(link) === 'backbone' ? 'turun ke lantai dasar di kedua ujung' : '3,5 m per lantai'}). {devF(link.a) && floorLabel(devF(link.a)!)} dan {devF(link.b) && floorLabel(devF(link.b)!)}</p> })()}
      <p className={HINT}>Panjang jalur: <span className="font-emphasis text-fg">{unit(lenOf(link), 'm', 1)}</span> ({(link.via?.length ?? 0)} belokan manual{link.route === 'orth' ? ', rute siku otomatis' : ''}). Seret titik di kabel untuk membelok.</p>
      <div className="border-t border-line pt-3">
        <ActionRow icon={ArrowRight} label="Lurus" onClick={() => routeLinks([link.id], 'straight')} />
        <ActionRow icon={CornerDownRight} label="Siku otomatis" onClick={() => routeLinks([link.id], 'orth')} />
        <ActionRow icon={Route} label="Rute lewat koridor" onClick={() => runAutoRoute([link.id])} />
        <ActionRow icon={Magnet} label="Tempel ke tembok" onClick={() => { const m = mPerDeg(link.via?.[0]?.[1] ?? -7); updateLink(link.id, { via: link.via?.map((p) => wallSnap(p, 1 / m.x)?.pt ?? p), route: 'straight' }) }} />
        <ActionRow icon={MoveHorizontal} label="Rapikan miring" onClick={() => straightenLink(link.id)} />
      </div>
    </div>
  )
}

export function DoorInspector({ door }: { door: Doors['features'][number] }) {
  const setDoorWidth = useDataStore((s) => s.setDoorWidth), updateDoor = useDataStore((s) => s.updateDoor)
  return (
    <div className="flex flex-col gap-2">
      <PropRow label="Lebar"><NumScrub label="" ariaLabel="Lebar pintu (m)" value={door.properties.width} digits={2} step={0.1} min={0.4} unit="m" onCommit={(v) => setDoorWidth(door.properties.id, v)} /></PropRow>
      <SwitchRow label="Tampilkan terbuka" value={!!door.properties.open} onChange={(v) => updateDoor(door.properties.id, { open: v })} />
      {door.properties.open && (
        <>
          <SwitchRow label="Ayun ke luar" value={!!door.properties.out} onChange={(v) => updateDoor(door.properties.id, { out: v })} />
          <SwitchRow label="Engsel dibalik" value={!!door.properties.flip} onChange={(v) => updateDoor(door.properties.id, { flip: v })} />
        </>
      )}
      <p className={HINT}>Seret pegangan pintu di peta untuk menggeser di sepanjang sisi ruangan.</p>
    </div>
  )
}

// Isian nama perangkat ada di kepala Properti (atribut form) supaya tetap terbaca formulir WebMCP edit_device
export const DEVICE_FORM = 'edit-device'

export function DeviceInspector({ dev }: { dev: Devices['features'][number] }) {
  const data = useDataStore((s) => s.data), updateDevice = useDataStore((s) => s.updateDevice), addLink = useDataStore((s) => s.addLink)
  const ed = useEditorStable()
  const { select } = ed
  if (!data) return null
  const { devName, floorLabel } = helpers(data)
  return (
    <div>
      <form
        id={DEVICE_FORM}
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          // jalur WebMCP / Enter: nilai tak valid ditolak, sama seperti isian per ketukan
          if (!String(fd.get('name') ?? '').trim() || !okIp(String(fd.get('ip') ?? '')) || !okMac(String(fd.get('mac') ?? ''))) return void toast.error('Nama, IP, atau MAC tidak valid.')
          updateDevice(dev.properties.id, {
            name: String(fd.get('name') ?? dev.properties.name),
            type: (String(fd.get('type') ?? dev.properties.type) as DeviceType),
            ip: String(fd.get('ip') ?? dev.properties.ip),
            mac: String(fd.get('mac') ?? dev.properties.mac ?? '') || undefined,
            model: String(fd.get('model') ?? dev.properties.model ?? '') || undefined,
            notes: String(fd.get('notes') ?? dev.properties.notes ?? '') || undefined,
            room: String(fd.get('room') ?? dev.properties.room),
          })
          toast.success('Perangkat diperbarui.')
        }}
        {...webmcpFormProps({
          name: 'edit_device',
          description: 'Update properties of the currently selected network device (name, type, IP, MAC, model, notes, room).',
          autoSubmit: false,
        })}
      >
        <input type="hidden" name="type" value={dev.properties.type} {...webmcpParamProps('Device type: router, switch, ap, server, ups, or patch.')} />
        <Selector label="Jenis" size="sm" value={dev.properties.type} onChange={(v) => updateDevice(dev.properties.id, { type: v as DeviceType })} options={DEVICE_OPTIONS} />
        <div className="flex flex-col gap-2">
          <span className="text-caption font-emphasis text-fg">Status (simulasi)</span>
          <StatusSwitch dev={dev.properties} className="" />
        </div>
        {canPickMount(dev.properties) && (
          <div className="flex flex-col gap-2">
            <span className="text-caption font-emphasis text-fg">Pemasangan (3D)</span>
            <SegmentedControl label="Pemasangan perangkat di 3D" size="sm" className="self-start" value={mountOf(dev.properties)} onChange={(v) => updateDevice(dev.properties.id, { mount: v as DeviceProps['mount'] })}>
              {MOUNTS.map((m) => <SegmentedControlItem key={m.value} value={m.value} label={m.label} />)}
            </SegmentedControl>
          </div>
        )}
        {(() => {
          const ip = dev.properties.ip?.trim() ?? ''
          const dup = ip ? data.devices.features.filter((f) => f.properties.id !== dev.properties.id && f.properties.ip?.trim() === ip) : []
          return <>
            <hr className="border-0 border-t border-line" />
            <CheckedField key={`ip-${dev.properties.id}`} label="IP" name="ip" param={webmcpParamProps('IPv4 address (e.g. 192.168.1.10).')} value={dev.properties.ip} placeholder="192.168.1.10" valid={okIp} msg="Format IP tidak valid (contoh: 192.168.1.10)" onCommit={(v) => updateDevice(dev.properties.id, { ip: v })} />
            {dup.length > 0 && <p className={ERR}>IP sama dengan {dup.map((f) => f.properties.name).join(', ')}</p>}
            <CheckedField key={`mac-${dev.properties.id}`} label="MAC" name="mac" param={webmcpParamProps('MAC address (AA:BB:CC:DD:EE:FF).')} value={dev.properties.mac ?? ''} placeholder="AA:BB:CC:DD:EE:FF" valid={okMac} msg="Format MAC: 6 pasang heksa, mis. AA:BB:CC:DD:EE:FF" onCommit={(v) => updateDevice(dev.properties.id, { mac: v.trim() || undefined })} />
            {dev.properties.type === 'ap' && <>
              <TextInput
                label="Daya pancar (dBm)"
                size="sm"
                type="number"
                min={String(TX_POWER_MIN)}
                max={String(TX_POWER_MAX)}
                placeholder="20"
                value={dev.properties.txPower === undefined ? '' : String(dev.properties.txPower)}
                onChange={(v) => {
                  if (v === '') return updateDevice(dev.properties.id, { txPower: undefined })
                  const n = Number(v)
                  if (Number.isFinite(n)) updateDevice(dev.properties.id, { txPower: clampTxPower(n) })
                }}
              />
              <Selector label="Pita frekuensi" size="sm" value={dev.properties.band ?? ''} onChange={(v) => updateDevice(dev.properties.id, { band: (v || undefined) as WifiBand | undefined })}
                options={[{ value: '', label: 'Bawaan (2,4 GHz)' }, { value: '2.4', label: '2,4 GHz' }, { value: '5', label: '5 GHz' }, { value: '6', label: '6 GHz' }]} />
              <TextInput label="Kanal" size="sm" type="number" min="1" max="233" step="1" list="wifi-channels" placeholder="otomatis" value={dev.properties.channel === undefined ? '' : String(dev.properties.channel)} onChange={(v) => {
                if (v === '') return updateDevice(dev.properties.id, { channel: undefined })
                const ch = Math.round(Number(v))
                if (Number.isInteger(ch) && ch >= 1 && ch <= 233) updateDevice(dev.properties.id, { channel: ch })
              }} />
              <datalist id="wifi-channels">{BAND_CHANNELS[dev.properties.band ?? '2.4'].map((c) => <option key={c} value={c} />)}</datalist>
            </>}
            <TextInput label="Daya PoE (W)" size="sm" type="number" min="0" max="100" placeholder={String(defaultPoeDrawW(dev.properties.type))} value={dev.properties.poeDrawW === undefined ? '' : String(dev.properties.poeDrawW)} onChange={(v) => updateDevice(dev.properties.id, { poeDrawW: v === '' ? undefined : Math.max(0, Math.min(100, Number(v))) })} />
            <Selector
              label="Vendor"
              size="sm"
              value={dev.properties.vendor ?? ''}
              onChange={(v) => updateDevice(dev.properties.id, { vendor: (v || undefined) as DeviceVendor | undefined })}
              options={VENDOR_OPTIONS}
            />
            <Selector
              label="Sumber daya (powered by)"
              size="sm"
              value={dev.properties.poweredBy ?? ''}
              hasSearch
              onChange={(v) => updateDevice(dev.properties.id, { poweredBy: v || undefined })}
              options={[
                { value: '', label: 'Tidak ada' },
                ...data.devices.features
                  .filter((f) => f.properties.id !== dev.properties.id)
                  .sort((a, b) => Number(b.properties.type === 'ups') - Number(a.properties.type === 'ups') || a.properties.name.localeCompare(b.properties.name))
                  .map((f) => ({ value: f.properties.id, label: f.properties.name })),
              ]}
            />
            <TextInput
              label="VLAN manajemen"
              size="sm"
              type="number"
              min="1"
              max="4094"
              step="1"
              placeholder="mis. 10"
              value={dev.properties.mgmtVlan === undefined ? '' : String(dev.properties.mgmtVlan)}
              onChange={(v) => {
                if (v === '') return updateDevice(dev.properties.id, { mgmtVlan: undefined })
                const n = Math.round(Number(v))
                if (Number.isInteger(n) && n >= 1 && n <= 4094) updateDevice(dev.properties.id, { mgmtVlan: n })
              }}
            />
          </>
        })()}
        <details className="group border-t border-line pt-2 text-caption">
          <summary className={SUMMARY}>{CHEV}Model &amp; catatan{dev.properties.model ? `, ${dev.properties.model}` : ''}</summary>
          <div className="mt-2 flex flex-col gap-3">
            <Selector label="Preset model" size="sm" value="" placeholder="pilih untuk mengisi otomatis..." onChange={(v) => { const pr = PRESETS[Number(v)]; if (pr) updateDevice(dev.properties.id, { type: pr.type, model: pr.model, ports: pr.ports, notes: pr.notes }) }}
              options={PRESETS.map((pr, i) => ({ value: String(i), label: pr.label }))} />
            <TextInput label="Model" size="sm" htmlName="model" value={dev.properties.model ?? ''} onChange={(v) => updateDevice(dev.properties.id, { model: v })} />
            <TextInput label="Catatan" size="sm" htmlName="notes" value={dev.properties.notes ?? ''} onChange={(v) => updateDevice(dev.properties.id, { notes: v })} />
            <TextInput label="LibreNMS (hostname / device ID)" size="sm" title="Kosong = dicocokkan otomatis lewat IP, lalu nama (sysName/hostname)" value={dev.properties.librenms ?? ''} placeholder="otomatis dari IP / nama" onChange={(v) => updateDevice(dev.properties.id, { librenms: v || undefined })} />
            <TextInput label="Ruang (otomatis dari posisi)" size="sm" htmlName="room" value={dev.properties.room} onChange={(v) => updateDevice(dev.properties.id, { room: v })} />
          </div>
        </details>
      </form>
      {(() => {
        const mine = data.links.filter((l) => l.a === dev.properties.id || l.b === dev.properties.id)
        const used = mine.length, over = dev.properties.ports !== undefined && used > dev.properties.ports
        const poe = dev.properties.type === 'switch' ? poeUsage(dev.properties.id, data.devices.features, data.links) : null
        return (
          <details className="group mt-1 text-caption" open={over || !!poe?.over}>
            <summary className={SUMMARY}>
              {CHEV}
              <span>Port{dev.properties.ports !== undefined ? `, ${used}/${dev.properties.ports} terpakai` : ''}{poe?.budget !== null && poe ? `, PoE ${num(poe.used, 1)}/${poe.budget} W` : ''}</span>
              {(over || poe?.over) && <AlertTriangle aria-hidden="true" size={16} className="ml-1 shrink-0 text-status-danger" />}
            </summary>
            <div className="mt-2 flex flex-col gap-3">
              <TextInput label="Jumlah port" size="sm" type="number" min="0" value={dev.properties.ports === undefined ? '' : String(dev.properties.ports)} onChange={(v) => updateDevice(dev.properties.id, { ports: v === '' ? undefined : Number(v) })} />
              {dev.properties.type === 'switch' && (
                <TextInput label="Anggaran PoE (W)" size="sm" type="number" min="0" max="2000" placeholder="mis. 370" value={dev.properties.poeBudgetW === undefined ? '' : String(dev.properties.poeBudgetW)} onChange={(v) => updateDevice(dev.properties.id, { poeBudgetW: v === '' ? undefined : Math.max(0, Math.min(2000, Number(v))) })} />
              )}
              {dev.properties.ports !== undefined && <p className={over ? ERR : HINT}>Port terpakai: {used} / {dev.properties.ports}{over ? ' (kelebihan)' : ''}</p>}
              <PortGrid dev={dev.properties} links={data.links} names={Object.fromEntries(data.devices.features.map((f) => [f.properties.id, f.properties.name]))} devices={data.devices.features} editable />
            </div>
          </details>
        )
      })()}
      <DeviceRackEditor dev={dev} data={data} onSelectDevice={(d) => select([d.id])} />
      {(() => {
        const mine = data.links.filter((l) => l.a === dev.properties.id || l.b === dev.properties.id)
        const linked = new Set(mine.flatMap((l) => (l.a === dev.properties.id ? [l.b] : [l.a])))
        const others = data.devices.features.filter((f) => f.properties.id !== dev.properties.id && !linked.has(f.properties.id))
        const groups = new Map<string, typeof others>()
        others.forEach((f) => groups.set(floorLabel(f), [...(groups.get(floorLabel(f)) ?? []), f]))
        return (
          <details className="group mt-1 text-caption">
            <summary className={SUMMARY}>{CHEV}Kabel, {mine.length} tersambung</summary>
            <div className="mt-2 flex flex-col gap-2">
              {mine.map((l) => (
                <p key={l.id} className={HINT}>{l.kind}: {devName(l.a === dev.properties.id ? l.b : l.a)}{(l.a === dev.properties.id ? l.portA : l.portB) ? ` (${l.a === dev.properties.id ? l.portA : l.portB})` : ''} <Button label="pilih" variant="secondary" size="sm" onClick={() => select([l.id])} /></p>
              ))}
              <div className="flex items-center gap-2">
                <Selector label="Jenis kabel baru" size="sm" value={ed.linkKind} onChange={(v) => ed.setLinkKind(v as LinkKind)} options={LINKS.map((k) => ({ value: k.id, label: k.label }))} />
                <Selector label="Sambung ke (lantai / gedung lain)" size="sm" value="" placeholder="pilih tujuan" hasSearch onChange={(v) => { if (!v) return; const lid = addLink(dev.properties.id, v, ed.linkKind); if (lid) select([lid]) }}
                  options={[...groups].map(([g, fs]) => ({ type: 'section' as const, title: g, options: fs.map((f) => ({ value: f.properties.id, label: f.properties.name })) }))} />
              </div>
              <p className={HINT}>Di lantai yang sama: alat Kabel (K) di toolbar, klik perangkat asal lalu tujuan.</p>
            </div>
          </details>
        )
      })()}
    </div>
  )
}

