// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tidak ada, khusus kompilator StyleX; token tema dijaga aturan 14 dan 15
import * as stylex from '@stylexjs/stylex'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import { expect, test } from 'vitest'
import { mq, net } from '../src/styles/app.stylex'

const s = stylex.create({ a: { color: net.down, backgroundColor: colorVars['--color-background-surface'], display: { default: 'block', [mq.phone]: 'none' } } })

test('StyleX dikompilasi di tes: token app dan token Astryx jadi kelas atomik', () => {
  expect(stylex.props(s.a).className).toMatch(/\bnm[0-9a-z]+/)
})
