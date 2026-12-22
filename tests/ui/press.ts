import { fireEvent } from '@testing-library/react'

/** Klik mouse penuh (pointerdown..click): Base UI membuka Select/Menu di pointerdown/mousedown, bukan di click. */
export function press(el: Element) {
  const o = { pointerType: 'mouse', button: 0, bubbles: true }
  fireEvent.pointerDown(el, o)
  fireEvent.mouseDown(el, { button: 0 })
  fireEvent.pointerUp(el, o)
  fireEvent.mouseUp(el, { button: 0 })
  fireEvent.click(el, { button: 0 })
}
