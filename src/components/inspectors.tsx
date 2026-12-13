import { useState } from 'react'
import { AlertTriangle, ArrowRight, CornerDownRight, Magnet, MoveHorizontal, Route } from '../icons'
import { useDataStore } from '../dataStore'
import { useEditorStable, wallSnap } from '../editorStore'
import type { DeviceType, LinkKind, WifiBand } from '../types'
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
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../styles/app.stylex'
import { fw, t } from '../styles/ui'
import { kit } from '../styles/kit'
import { webmcpFormProps, webmcpParamProps } from '../webmcp'
import { Button } from '@astryxdesign/core/Button'
import { ActionRow, NumScrub, PropRow, SwitchRow } from './editor/kit'
import { Selector } from '@astryxdesign/core/Selector'
import { toast } from '../toast'

import type { Doors, Devices, Link } from '../types'
import type { Data } from '../dataStore'
import { floorLabel } from '../dataUtil'
import { num, unit } from '../format'

// Isi Properti objek terpilih di editor: kabel, pintu, perangkat. Kepala & aksi ada di editor/Properti.tsx, ruangan/tangga di editor/props/RoomProps.tsx.
// Isian teks yang hanya menyimpan nilai valid (autosimpan per ketukan, kolaboratif lewat Yjs). Nilai salah tetap di kotak + pesan galat, data tidak berubah.
function CheckedField({ label, name, param, placeholder, value, valid, msg, onCommit }: { label: string; name: string; param: Record<string, string>; placeholder?: string; value: string; valid: (v: string) => boolean; msg: string; onCommit: (v: string) => void }) {
  const [txt, setTxt] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) { setSeen(value); setTxt(value) } // nilai berubah dari luar (undo, kolaborator): ikuti
  const bad = !valid(txt)
  return <>
    <label {...stylex.props(kit.label)}>{label} <input name={name} {...param} placeholder={placeholder} {...stylex.props(kit.field, kit.input, kit.labelField, bad && s.bad)} value={txt} onChange={(e) => { setTxt(e.target.value); if (valid(e.target.value)) onCommit(e.target.value) }} /></label>
    {bad && <p {...stylex.props(kit.err)}>{msg}</p>}
  </>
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
    <div>
      <Selector label="Jenis" size="sm" value={link.kind} onChange={(v) => updateLink(link.id, { kind: v as LinkKind })} options={LINKS.map((l) => ({ value: l.id, label: l.label }))} />
      <label {...stylex.props(kit.label)}>Label <input {...stylex.props(kit.field, kit.input, kit.labelField)} value={link.label ?? ''} onChange={(e) => updateLink(link.id, { label: e.target.value })} /></label>
      <div {...stylex.props(kit.grid2)}>
        <label {...stylex.props(kit.label)}>Port {devName(link.a)} <input {...stylex.props(kit.field, kit.input, kit.labelField)} value={link.portA ?? ''} placeholder="ether1" onChange={(e) => updateLink(link.id, { portA: e.target.value })} /></label>
        <label {...stylex.props(kit.label)}>Port {devName(link.b)} <input {...stylex.props(kit.field, kit.input, kit.labelField)} value={link.portB ?? ''} placeholder="ether2" onChange={(e) => updateLink(link.id, { portB: e.target.value })} /></label>
      </div>
      {scopeOf(link) !== 'floor' && (() => { const a = devF(link.a), b = devF(link.b), m = a && b ? linkMeta(link, a, b) : null; return m && <p {...stylex.props(kit.hint)}><b>Kabel {SCOPE[scopeOf(link)]}</b>: {unit(m.flat, 'm', 1)} mendatar + {unit(m.rise, 'm', 1)} vertikal ({scopeOf(link) === 'backbone' ? 'turun ke lantai dasar di kedua ujung' : '3,5 m per lantai'}). {devF(link.a) && floorLabel(devF(link.a)!)} ↔ {devF(link.b) && floorLabel(devF(link.b)!)}</p> })()}
      <p {...stylex.props(kit.hint)}>Panjang jalur: <b>{unit(lenOf(link), 'm', 1)}</b> ({(link.via?.length ?? 0)} belokan manual{link.route === 'orth' ? ', rute siku otomatis' : ''}). Seret titik di kabel untuk membelok.</p>
      <h3 {...stylex.props(kit.h3)}>Jalur</h3>
      <ActionRow icon={ArrowRight} label="Lurus" onClick={() => routeLinks([link.id], 'straight')} />
      <ActionRow icon={CornerDownRight} label="Siku otomatis" onClick={() => routeLinks([link.id], 'orth')} />
      <ActionRow icon={Route} label="Rute lewat koridor" onClick={() => runAutoRoute([link.id])} />
      <ActionRow icon={Magnet} label="Tempel ke tembok" onClick={() => { const m = mPerDeg(link.via?.[0]?.[1] ?? -7); updateLink(link.id, { via: link.via?.map((p) => wallSnap(p, 1 / m.x)?.pt ?? p), route: 'straight' }) }} />
      <ActionRow icon={MoveHorizontal} label="Rapikan miring" onClick={() => straightenLink(link.id)} />
    </div>
  )
}

export function DoorInspector({ door }: { door: Doors['features'][number] }) {
  const setDoorWidth = useDataStore((s) => s.setDoorWidth), updateDoor = useDataStore((s) => s.updateDoor)
  return (
    <div {...stylex.props(s.col)}>
      <PropRow label="Lebar"><NumScrub label="" ariaLabel="Lebar pintu (m)" value={door.properties.width} digits={2} step={0.1} min={0.4} unit="m" onCommit={(v) => setDoorWidth(door.properties.id, v)} /></PropRow>
      <SwitchRow label="Tampilkan terbuka" value={!!door.properties.open} onChange={(v) => updateDoor(door.properties.id, { open: v })} />
      {door.properties.open && (
        <>
          <SwitchRow label="Ayun ke luar" value={!!door.properties.out} onChange={(v) => updateDoor(door.properties.id, { out: v })} />
          <SwitchRow label="Engsel dibalik" value={!!door.properties.flip} onChange={(v) => updateDoor(door.properties.id, { flip: v })} />
        </>
      )}
      <p {...stylex.props(kit.hint)}>Seret pegangan pintu di peta untuk menggeser di sepanjang sisi ruangan.</p>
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
        <input type="hidden" name="type" value={dev.properties.type} {...webmcpParamProps('Device type: router, switch, ap, or server.')} />
        <Selector label="Jenis" size="sm" value={dev.properties.type} onChange={(v) => updateDevice(dev.properties.id, { type: v as DeviceType })} options={DEVICES.map((d) => ({ value: d.id, label: d.label }))} />
        <div {...stylex.props(s.status, t.caption, fw.title)}>Status (simulasi)<StatusSwitch dev={dev.properties} /></div>
        {(() => {
          const ip = dev.properties.ip?.trim() ?? ''
          const dup = ip ? data.devices.features.filter((f) => f.properties.id !== dev.properties.id && f.properties.ip?.trim() === ip) : []
          return <>
            <h3 {...stylex.props(kit.h3)}>Jaringan</h3>
            <CheckedField key={`ip-${dev.properties.id}`} label="IP" name="ip" param={webmcpParamProps('IPv4 address (e.g. 192.168.1.10).')} value={dev.properties.ip} placeholder="192.168.1.10" valid={okIp} msg="Format IP tidak valid (contoh: 192.168.1.10)" onCommit={(v) => updateDevice(dev.properties.id, { ip: v })} />
            {dup.length > 0 && <p {...stylex.props(kit.err)}>IP sama dengan {dup.map((f) => f.properties.name).join(', ')}</p>}
            <CheckedField key={`mac-${dev.properties.id}`} label="MAC" name="mac" param={webmcpParamProps('MAC address (AA:BB:CC:DD:EE:FF).')} value={dev.properties.mac ?? ''} placeholder="AA:BB:CC:DD:EE:FF" valid={okMac} msg="Format MAC: 6 pasang heksa, mis. AA:BB:CC:DD:EE:FF" onCommit={(v) => updateDevice(dev.properties.id, { mac: v.trim() || undefined })} />
            {dev.properties.type === 'ap' && <>
              <label {...stylex.props(kit.label)}>Daya pancar (dBm) <input {...stylex.props(kit.field, kit.input, kit.labelField)} type="number" min="0" max="36" placeholder="20" value={dev.properties.txPower ?? ''} onChange={(e) => updateDevice(dev.properties.id, { txPower: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
              <div>
                <Selector label="Pita frekuensi" size="sm" value={dev.properties.band ?? ''} onChange={(v) => updateDevice(dev.properties.id, { band: (v || undefined) as WifiBand | undefined })}
                  options={[{ value: '', label: 'Bawaan (2,4 GHz)' }, { value: '2.4', label: '2,4 GHz' }, { value: '5', label: '5 GHz' }, { value: '6', label: '6 GHz' }]} />
                <label {...stylex.props(kit.label)}>Kanal
                  <input {...stylex.props(kit.field, kit.input, kit.labelField)} type="number" min="1" max="233" step="1" list="wifi-channels" placeholder="otomatis" value={dev.properties.channel ?? ''} onChange={(e) => {
                    if (e.target.value === '') return updateDevice(dev.properties.id, { channel: undefined })
                    const ch = Math.round(Number(e.target.value))
                    if (Number.isInteger(ch) && ch >= 1 && ch <= 233) updateDevice(dev.properties.id, { channel: ch })
                  }} />
                </label>
              </div>
              <datalist id="wifi-channels">{BAND_CHANNELS[dev.properties.band ?? '2.4'].map((c) => <option key={c} value={c} />)}</datalist>
            </>}
            <label {...stylex.props(kit.label)}>Daya PoE (W) <input {...stylex.props(kit.field, kit.input, kit.labelField)} type="number" min="0" max="100" placeholder={String(defaultPoeDrawW(dev.properties.type))} value={dev.properties.poeDrawW ?? ''} onChange={(e) => { const v = e.target.value; updateDevice(dev.properties.id, { poeDrawW: v === '' ? undefined : Math.max(0, Math.min(100, Number(v))) }) }} /></label>
          </>
        })()}
        <details {...stylex.props(s.fold, t.caption)}>
          <summary {...stylex.props(kit.summary)}>Model &amp; catatan{dev.properties.model ? ` · ${dev.properties.model}` : ''}</summary>
          <Selector label="Preset model" size="sm" value="" placeholder="pilih untuk mengisi otomatis..." onChange={(v) => { const pr = PRESETS[Number(v)]; if (pr) updateDevice(dev.properties.id, { type: pr.type, model: pr.model, ports: pr.ports, notes: pr.notes }) }}
            options={PRESETS.map((pr, i) => ({ value: String(i), label: pr.label }))} />
          <label {...stylex.props(kit.label)}>Model <input name="model" {...stylex.props(kit.field, kit.input, kit.labelField)} value={dev.properties.model ?? ''} onChange={(e) => updateDevice(dev.properties.id, { model: e.target.value })} /></label>
          <label {...stylex.props(kit.label)}>Catatan <input name="notes" {...stylex.props(kit.field, kit.input, kit.labelField)} value={dev.properties.notes ?? ''} onChange={(e) => updateDevice(dev.properties.id, { notes: e.target.value })} /></label>
          <label {...stylex.props(kit.label)} title="Kosong = dicocokkan otomatis lewat IP, lalu nama (sysName/hostname)">LibreNMS (hostname / device ID) <input {...stylex.props(kit.field, kit.input, kit.labelField)} value={dev.properties.librenms ?? ''} placeholder="otomatis dari IP / nama" onChange={(e) => updateDevice(dev.properties.id, { librenms: e.target.value || undefined })} /></label>
          <label {...stylex.props(kit.label)}>Ruang (otomatis dari posisi) <input name="room" {...stylex.props(kit.field, kit.input, kit.labelField)} value={dev.properties.room} onChange={(e) => updateDevice(dev.properties.id, { room: e.target.value })} /></label>
        </details>
      </form>
      {(() => {
        const mine = data.links.filter((l) => l.a === dev.properties.id || l.b === dev.properties.id)
        const used = mine.length, over = dev.properties.ports !== undefined && used > dev.properties.ports
        const poe = dev.properties.type === 'switch' ? poeUsage(dev.properties.id, data.devices.features, data.links) : null
        return (
          <details {...stylex.props(s.fold, t.caption)} open={over || !!poe?.over}>
            <summary {...stylex.props(kit.summary)}>
              <span>Port{dev.properties.ports !== undefined ? ` · ${used}/${dev.properties.ports} terpakai` : ''}{poe?.budget !== null && poe ? ` · PoE ${num(poe.used, 1)}/${poe.budget} W` : ''}</span>
              {(over || poe?.over) && <AlertTriangle aria-hidden="true" size={16} {...stylex.props(s.warn)} />}
            </summary>
            <label {...stylex.props(kit.label)}>Jumlah port <input {...stylex.props(kit.field, kit.input, kit.labelField)} type="number" min="0" value={dev.properties.ports ?? ''} onChange={(e) => updateDevice(dev.properties.id, { ports: e.target.value === '' ? undefined : Number(e.target.value) })} /></label>
            {dev.properties.type === 'switch' && (
              <label {...stylex.props(kit.label)}>Anggaran PoE (W) <input {...stylex.props(kit.field, kit.input, kit.labelField)} type="number" min="0" max="2000" placeholder="mis. 370" value={dev.properties.poeBudgetW ?? ''} onChange={(e) => { const v = e.target.value; updateDevice(dev.properties.id, { poeBudgetW: v === '' ? undefined : Math.max(0, Math.min(2000, Number(v))) }) }} /></label>
            )}
            {dev.properties.ports !== undefined && <p {...stylex.props(over ? kit.err : kit.hint)}>Port terpakai: {used} / {dev.properties.ports}{over ? ' (kelebihan)' : ''}</p>}
            <PortGrid dev={dev.properties} links={data.links} names={Object.fromEntries(data.devices.features.map((f) => [f.properties.id, f.properties.name]))} devices={data.devices.features} editable />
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
          <details {...stylex.props(s.fold, t.caption)}>
            <summary {...stylex.props(kit.summary)}>Kabel · {mine.length} tersambung</summary>
            {mine.map((l) => (
              <p key={l.id} {...stylex.props(kit.hint)}>{l.kind}: {devName(l.a === dev.properties.id ? l.b : l.a)}{(l.a === dev.properties.id ? l.portA : l.portB) ? ` (${l.a === dev.properties.id ? l.portA : l.portB})` : ''} <Button label="pilih" variant="secondary" size="sm" onClick={() => select([l.id])} /></p>
            ))}
            <div {...stylex.props(kit.row)}>
              <Selector label="Jenis kabel baru" size="sm" value={ed.linkKind} onChange={(v) => ed.setLinkKind(v as LinkKind)} options={LINKS.map((k) => ({ value: k.id, label: k.label }))} />
              <Selector label="Sambung ke (lantai / gedung lain)" size="sm" value="" placeholder="pilih tujuan" hasSearch onChange={(v) => { if (!v) return; const lid = addLink(dev.properties.id, v, ed.linkKind); if (lid) select([lid]) }}
                options={[...groups].map(([g, fs]) => ({ type: 'section' as const, title: g, options: fs.map((f) => ({ value: f.properties.id, label: f.properties.name })) }))} />
            </div>
            <p {...stylex.props(kit.hint)}>Di lantai yang sama: alat Kabel (K) di toolbar, klik perangkat asal lalu tujuan.</p>
          </details>
        )
      })()}
    </div>
  )
}

const s = stylex.create({
  col: { display: 'flex', flexDirection: 'column', gap: '0.375rem' },
  status: { marginTop: '0.5rem', color: c.muted },
  fold: { marginTop: '0.5rem' },
  warn: { marginLeft: '0.25rem', flexShrink: 0, color: c.error },
  // kit.field + border-(--color-error): hover/fokus tetap menang atas warna galat, seperti urutan CSS Tailwind
  bad: {
    borderColor: {
      default: c.error,
      ':enabled:hover': { default: null, [bp.hover]: 'color-mix(in oklab, var(--color-fg) 70%, transparent)' },
      ':focus-visible': c.accent,
      ':disabled': c.border,
    },
  },
})
