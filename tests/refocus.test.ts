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
  it('menunggu kontrol pemanggil yang masih beranimasi keluar', async () => {
    document.body.innerHTML = '<button id="c">tutup</button><button id="t" data-t>t</button>'
    const c = document.getElementById('c')!, t = document.getElementById('t')!
    t.getClientRects = () => [{}] as unknown as DOMRectList
    c.focus()
    refocus('[data-t]')
    await frame()
    c.remove()
    await frame(); await frame()
    expect(document.activeElement).toBe(t)
  })
  it('tidak merebut fokus yang dipindah pengguna sesudah panggilan', async () => {
    document.body.innerHTML = '<input id="i"><button id="b" data-y>b</button>'
    const b = document.getElementById('b')!
    b.getClientRects = () => [{}] as unknown as DOMRectList
    refocus('[data-y]')
    ;(document.getElementById('i') as HTMLInputElement).focus()
    await frame(); await frame()
    expect(document.activeElement?.id).toBe('i')
  })
})
