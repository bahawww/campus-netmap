// Sisi Astryx untuk halaman paritas W4 (app/dev/parity-w4). Di luar app/ dan src/ui/ karena penjaga melarang impor Astryx di sana; dibuang bersama Astryx (Fase 4).
import type { ReactNode } from 'react'
import { Theme } from '@astryxdesign/core/theme'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import { Button } from '@astryxdesign/core/Button'
import { Popover } from '@astryxdesign/core/Popover'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { BottomSheet } from '@astryxdesign/core/BottomSheet'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { LayerProvider } from '@astryxdesign/core/Layer'
import { useToast } from '@astryxdesign/core/Toast'
import { CommandPalette, CommandPaletteFooter, CommandPaletteInput, useCommandPaletteContext } from '@astryxdesign/core/CommandPalette'
import { themes, defaultThemeSlug } from '../astryx-themes'
import { idID } from '../astryx-id'
import { useTheme } from '../theme'

export const astryxKit = { Button, Popover, DropdownMenu, BottomSheet, Tooltip, LayerProvider, useToast, CommandPalette, CommandPaletteFooter, CommandPaletteInput, useCommandPaletteContext }

// Theme dipasang di kedua sisi: selama Astryx masih ada, hanya ia yang menaruh token warna netmap (--color-background-*, dst.).
export function AstryxRoot({ children }: { children: ReactNode }) {
  const mode = useTheme((s) => s.mode)
  return (
    <Theme theme={themes[defaultThemeSlug]} mode={mode}>
      <InternationalizationProvider locale="id-ID" messages={{ 'id-ID': idID }}>{children}</InternationalizationProvider>
    </Theme>
  )
}
