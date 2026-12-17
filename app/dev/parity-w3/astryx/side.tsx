'use client'

import { Theme } from '@astryxdesign/core/theme'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Selector } from '@astryxdesign/core/Selector'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Switch } from '@astryxdesign/core/Switch'
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList'
import { DateTimeInput } from '@astryxdesign/core/DateTimeInput'
import { FormLayout } from '@astryxdesign/core/FormLayout'
import { Typeahead } from '@astryxdesign/core/Typeahead'
import { themes, defaultThemeSlug } from '../../../../src/astryx-themes'
import { idID } from '../../../../src/astryx-id'
import { Frame } from '../frame'
import type { Kit } from '../cases'

const kit: Kit = { TextInput, Selector, CheckboxInput, Switch, RadioList, RadioListItem, DateTimeInput, FormLayout, Typeahead }

// Sama dengan App.tsx: Theme netmap + katalog id-ID. Tanpa globals.css (Tailwind) supaya sisi Astryx sama dengan app hari ini.
export function AstryxSide() {
  return <Frame kit={kit} wrap={(children, dark) => (
    <Theme theme={themes[defaultThemeSlug]} mode={dark ? 'dark' : 'light'}>
      <InternationalizationProvider locale="id-ID" messages={{ 'id-ID': idID }}>{children}</InternationalizationProvider>
    </Theme>
  )} />
}
