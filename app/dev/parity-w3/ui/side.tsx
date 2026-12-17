'use client'

import '../../../globals.css'
import { Theme } from '@astryxdesign/core/theme'
import { themes, defaultThemeSlug } from '../../../../src/astryx-themes'
import { TextInput, Selector, CheckboxInput, Switch, RadioList, RadioListItem, DateTimeInput, FormLayout, Typeahead } from '../../../../src/ui'
import { Frame } from '../frame'
import type { Kit } from '../cases'

const kit: Kit = { TextInput, Selector, CheckboxInput, Switch, RadioList, RadioListItem, DateTimeInput, FormLayout, Typeahead }

export function UiSide() {
  return <Frame kit={kit} // Theme hanya memasok nilai variabel (:root Astryx menimpa globals.css di halaman ini); nilainya sama dengan token globals.css, jadi tanpa Astryx hasilnya sama.
    wrap={(children, dark) => <Theme theme={themes[defaultThemeSlug]} mode={dark ? 'dark' : 'light'}>{children}</Theme>} />
}
