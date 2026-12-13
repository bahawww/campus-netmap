// Potongan gaya bersama kit editor (pengganti utilitas Tailwind yang diulang di tiap komponen).
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion } from '../../../styles/app.stylex'

const colorProps = 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke'

export const k = stylex.create({
  // transition-colors + duration-fast + ease-out + motion-reduce:transition-none
  colors: { transitionProperty: { default: colorProps, [bp.reduce]: 'none' }, transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
  // transition-colors + duration-fast, tanpa ease (ease bawaan Tailwind)
  colorsFast: { transitionProperty: { default: colorProps, [bp.reduce]: 'none' }, transitionDuration: motion.fast, transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  // transition-transform (150ms, ease bawaan) + motion-reduce:transition-none
  turn: { transitionProperty: { default: 'transform, translate, scale, rotate', [bp.reduce]: 'none' }, transitionDuration: '150ms', transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  turnFast: { transitionProperty: { default: 'transform, translate, scale, rotate', [bp.reduce]: 'none' }, transitionDuration: motion.fast, transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)' },
  flip: { rotate: '180deg' },
  open: { rotate: '90deg' },
  // focus-visible:outline-2 outline-accent, offset 0 / 2 / -2 / 1
  ring0: { outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent } },
  ring: { outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineOffset: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent } },
  ringIn: { outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineOffset: { default: null, ':focus-visible': -2 }, outlineColor: { default: null, ':focus-visible': c.accent } },
  i16: { width: 16, height: 16 },
  i20: { width: 20, height: 20 },
  shrink: { flexShrink: 0 },
  muted: { color: c.muted },
})
