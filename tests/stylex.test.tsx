// @vitest-environment happy-dom
import * as stylex from '@stylexjs/stylex'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import { expect, test } from 'vitest'
import { mq, net } from '../src/styles/app.stylex'

const s = stylex.create({ a: { color: net.down, backgroundColor: colorVars['--color-background-surface'], display: { default: 'block', [mq.phone]: 'none' } } })

test('StyleX dikompilasi di tes: token app dan token Astryx jadi kelas atomik', () => {
  expect(stylex.props(s.a).className).toMatch(/\bnm[0-9a-z]+/)
})
