import type { ReactNode } from 'react'
import { ChevronRight, Plus, Sun, Moon } from 'lucide-react'
import { Badge as ABadge } from '@astryxdesign/core/Badge'
import { Button as AButton } from '@astryxdesign/core/Button'
import { IconButton as AIconButton } from '@astryxdesign/core/IconButton'
import { Kbd as AKbd } from '@astryxdesign/core/Kbd'
import { ProgressBar as AProgressBar } from '@astryxdesign/core/ProgressBar'
import { SegmentedControl as ASeg, SegmentedControlItem as ASegItem } from '@astryxdesign/core/SegmentedControl'
import { Skeleton as ASkeleton } from '@astryxdesign/core/Skeleton'
import { StatusDot as AStatusDot } from '@astryxdesign/core/StatusDot'
import { ToggleButton as AToggle } from '@astryxdesign/core/ToggleButton'
import { Badge, Button, IconButton, Kbd, ProgressBar, SegmentedControl, SegmentedControlItem, Skeleton, StatusDot, ToggleButton } from '../../../src/ui'

export type Case = {
  id: string
  /** Keadaan yang dipotret: rest selalu; hover dan focus bila disebut. */
  states?: ('hover' | 'focus')[]
  /** Lebar pembungkus (px), untuk komponen yang mengisi induk. */
  w?: number
  astryx: ReactNode
  ui: ReactNode
}

const noop = () => undefined
const ic = <Plus aria-hidden="true" size={16} />
const sizes = ['sm', 'md'] as const
const variants = ['primary', 'secondary', 'ghost', 'destructive'] as const

export function buildCases(): Case[] {
  const out: Case[] = []
  for (const v of variants) for (const s of sizes) {
    const p = { label: 'Simpan', variant: v, size: s } as const
    out.push({ id: `button/${v}/${s}`, states: ['hover', 'focus'], astryx: <AButton {...p} />, ui: <Button {...p} /> })
    out.push({ id: `button/${v}/${s}/disabled`, astryx: <AButton {...p} isDisabled />, ui: <Button {...p} isDisabled /> })
    out.push({ id: `button/${v}/${s}/loading`, astryx: <AButton {...p} isLoading />, ui: <Button {...p} isLoading /> })
    out.push({ id: `button/${v}/${s}/icon`, astryx: <AButton {...p} icon={ic} />, ui: <Button {...p} icon={ic} /> })
    out.push({ id: `button/${v}/${s}/end`, astryx: <AButton {...p} endContent={<ChevronRight aria-hidden="true" size={16} />} />, ui: <Button {...p} endContent={<ChevronRight aria-hidden="true" size={16} />} /> })
    out.push({ id: `button/${v}/${s}/full`, w: 240, astryx: <AButton {...p} width="100%" />, ui: <Button {...p} width="100%" /> })
  }
  out.push({ id: 'button/secondary/sm/link', astryx: <AButton label="Buka" variant="secondary" size="sm" href="#x" />, ui: <Button label="Buka" variant="secondary" size="sm" href="#x" /> })
  out.push({ id: 'button/secondary/sm/long', w: 120, astryx: <AButton label="Label yang sangat panjang sekali" variant="secondary" size="sm" />, ui: <Button label="Label yang sangat panjang sekali" variant="secondary" size="sm" /> })
  out.push({ id: 'button/ghost/sm/iconOnly', states: ['hover', 'focus'], astryx: <AButton label="Tambah" variant="ghost" size="sm" icon={ic} isIconOnly />, ui: <Button label="Tambah" variant="ghost" size="sm" icon={ic} isIconOnly /> })

  for (const v of ['ghost', 'secondary'] as const) for (const s of sizes) {
    const p = { label: 'Tutup', variant: v, size: s, icon: ic, onClick: noop } as const
    out.push({ id: `iconbutton/${v}/${s}`, states: ['hover', 'focus'], astryx: <AIconButton {...p} />, ui: <IconButton {...p} /> })
    out.push({ id: `iconbutton/${v}/${s}/disabled`, astryx: <AIconButton {...p} isDisabled />, ui: <IconButton {...p} isDisabled /> })
  }

  for (const s of sizes) {
    const mk = (extra: object) => ({ label: 'Lantai', size: s, isPressed: false, onPressedChange: noop, ...extra })
    out.push({ id: `toggle/${s}/off`, states: ['hover', 'focus'], astryx: <AToggle {...mk({})} />, ui: <ToggleButton {...mk({})} /> })
    out.push({ id: `toggle/${s}/on`, states: ['hover'], astryx: <AToggle {...mk({ isPressed: true })} />, ui: <ToggleButton {...mk({ isPressed: true })} /> })
    out.push({ id: `toggle/${s}/icon`, astryx: <AToggle {...mk({ icon: ic })} />, ui: <ToggleButton {...mk({ icon: ic })} /> })
    out.push({ id: `toggle/${s}/icon-on`, astryx: <AToggle {...mk({ icon: ic, isPressed: true })} />, ui: <ToggleButton {...mk({ icon: ic, isPressed: true })} /> })
    out.push({ id: `toggle/${s}/iconOnly`, astryx: <AToggle {...mk({ icon: ic, isIconOnly: true })} />, ui: <ToggleButton {...mk({ icon: ic, isIconOnly: true })} /> })
    out.push({ id: `toggle/${s}/disabled`, astryx: <AToggle {...mk({ isDisabled: true })} />, ui: <ToggleButton {...mk({ isDisabled: true })} /> })
    out.push({ id: `toggle/${s}/loading`, astryx: <AToggle {...mk({ isLoading: true })} />, ui: <ToggleButton {...mk({ isLoading: true })} /> })
  }

  for (const s of sizes) {
    const seg = (A: boolean, o: { layout?: 'hug' | 'fill'; isDisabled?: boolean; icons?: boolean; hidden?: boolean; itemDisabled?: boolean }) => {
      const C = A ? ASeg : SegmentedControl
      const I = A ? ASegItem : SegmentedControlItem
      return (
        <C label="Mode" size={s} value="b" onChange={noop} layout={o.layout} isDisabled={o.isDisabled}>
          <I value="a" label="Semua" icon={o.icons ? <Sun aria-hidden="true" size={16} /> : undefined} isLabelHidden={o.hidden} />
          <I value="b" label="Aktif" icon={o.icons ? <Moon aria-hidden="true" size={16} /> : undefined} isLabelHidden={o.hidden} />
          <I value="c" label="Mati" isDisabled={o.itemDisabled} />
        </C>
      )
    }
    out.push({ id: `seg/${s}/hug`, states: ['hover', 'focus'], astryx: seg(true, {}), ui: seg(false, {}) })
    out.push({ id: `seg/${s}/fill`, w: 320, astryx: seg(true, { layout: 'fill' }), ui: seg(false, { layout: 'fill' }) })
    out.push({ id: `seg/${s}/icons`, astryx: seg(true, { icons: true }), ui: seg(false, { icons: true }) })
    out.push({ id: `seg/${s}/iconsOnly`, astryx: seg(true, { icons: true, hidden: true }), ui: seg(false, { icons: true, hidden: true }) })
    out.push({ id: `seg/${s}/disabled`, astryx: seg(true, { isDisabled: true }), ui: seg(false, { isDisabled: true }) })
    out.push({ id: `seg/${s}/itemDisabled`, astryx: seg(true, { itemDisabled: true }), ui: seg(false, { itemDisabled: true }) })
  }
  out.push({
    id: 'seg/sm/statusdot',
    astryx: <ASeg label="Status" size="sm" value="up" onChange={noop}><ASegItem value="up" label="Normal" icon={<AStatusDot variant="success" label="Normal" />} /><ASegItem value="down" label="Mati" icon={<AStatusDot variant="error" label="Mati" />} /></ASeg>,
    ui: <SegmentedControl label="Status" size="sm" value="up" onChange={noop}><SegmentedControlItem value="up" label="Normal" icon={<StatusDot variant="success" label="Normal" />} /><SegmentedControlItem value="down" label="Mati" icon={<StatusDot variant="error" label="Mati" />} /></SegmentedControl>,
  })

  for (const v of ['neutral', 'info', 'warning', 'error'] as const) {
    out.push({ id: `badge/${v}`, astryx: <ABadge label="Aktif" variant={v} />, ui: <Badge label="Aktif" variant={v} /> })
    out.push({ id: `badge/${v}/icon`, astryx: <ABadge label="Offline" variant={v} icon={<Plus aria-hidden="true" size={16} />} />, ui: <Badge label="Offline" variant={v} icon={<Plus aria-hidden="true" size={16} />} /> })
  }
  out.push({ id: 'badge/default', astryx: <ABadge label="Baca saja" />, ui: <Badge label="Baca saja" /> })

  for (const v of ['success', 'error', 'warning', 'neutral'] as const) {
    out.push({ id: `statusdot/${v}`, astryx: <AStatusDot variant={v} label={v} />, ui: <StatusDot variant={v} label={v} /> })
  }

  out.push({ id: 'skeleton/block', w: 200, astryx: <ASkeleton width="100%" height={32} />, ui: <Skeleton width="100%" height={32} /> })
  out.push({ id: 'skeleton/fixed', astryx: <ASkeleton width={112} height={16} />, ui: <Skeleton width={112} height={16} /> })
  out.push({ id: 'skeleton/radius4', w: 200, astryx: <ASkeleton width="100%" height={56} radius={4} />, ui: <Skeleton width="100%" height={56} radius={4} /> })
  out.push({ id: 'skeleton/radius3', w: 200, astryx: <ASkeleton width="100%" height={40} radius={3} />, ui: <Skeleton width="100%" height={40} radius={3} /> })
  out.push({ id: 'skeleton/radius1', w: 200, astryx: <ASkeleton width="100%" height={40} radius={1} />, ui: <Skeleton width="100%" height={40} radius={1} /> })
  out.push({ id: 'skeleton/radius0', w: 200, astryx: <ASkeleton width="100%" height={24} radius={0} />, ui: <Skeleton width="100%" height={24} radius={0} /> })
  out.push({ id: 'skeleton/pct', w: 200, astryx: <ASkeleton width="67%" height={16} radius={2} />, ui: <Skeleton width="67%" height={16} radius={2} /> })

  out.push({ id: 'skeleton/index3', w: 200, astryx: <ASkeleton width="100%" height={16} index={3} />, ui: <Skeleton width="100%" height={16} index={3} /> })

  for (const k of ['mod+k', '↑↓', 'Enter', 'Shift+Enter', 'Esc', 'j', '/']) {
    out.push({ id: `kbd/${k}`, astryx: <AKbd keys={k} />, ui: <Kbd keys={k} /> })
  }

  for (const [v, val] of [['accent', 60], ['neutral', 30], ['warning', 90], ['error', 100], ['neutral', 0]] as const) {
    out.push({ id: `progress/${v}/${val}`, w: 200, astryx: <AProgressBar value={val} variant={v} label="Util" isLabelHidden />, ui: <ProgressBar value={val} variant={v} label="Util" isLabelHidden /> })
  }
  return out
}
