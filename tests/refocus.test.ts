// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { refocus } from '../src/components/refocus'

const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)))

describe('refocus', () => {
  it('memfokus selector pertama yang ada, menunggu elemen yang dimuat lambat', async () => {
    document.body.innerHTML = '<button id="a" data-x>a</button>'
    const a = document.getElementById('a')!
    a.getClientRects = () => [{}] as unknown as DOMRectList
    refocus('[data-missing]', '[data-x]')
    await frame(); await frame()
    expect(document.activeElement).toBe(a)
  })
  it('tidak merebut fokus yang sudah dipindah pengguna', async () => {
    document.body.innerHTML = '<input id="i"><button id="b" data-y>b</button>'
    const b = document.getElementById('b')!
    b.getClientRects = () => [{}] as unknown as DOMRectList
    ;(document.getElementById('i') as HTMLInputElement).focus()
    refocus('[data-y]')
    await frame(); await frame()
    expect(document.activeElement?.id).toBe('i')
  })
})
