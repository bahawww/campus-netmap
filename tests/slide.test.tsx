/** @jest-environment @happy-dom/jest-environment */
import { act, render, screen } from '@testing-library/react'
import { Slide } from '../src/components/editor/Slide'

const card = (id: string | null) => <Slide open={!!id} from="right">{id && <p>{id}</p>}</Slide>
const tick = (ms: number) => act(() => { jest.advanceTimersByTime(ms) })

describe('Slide', () => {
  beforeEach(() => { jest.useFakeTimers() })
  afterEach(() => { jest.useRealTimers() })

  it('menahan isi terakhir (inert) selama keluar lalu melepasnya tanpa menunggu event transisi', () => {
    const { rerender } = render(card('AP 1'))
    rerender(card(null))
    expect(screen.getByText('AP 1').closest('[inert]')).not.toBeNull()
    tick(1000)
    expect(screen.queryByText('AP 1')).toBeNull()
  })

  it('buka-tutup-buka cepat: kartu tetap terpasang, aktif, dan berisi pilihan baru', () => {
    const { rerender } = render(card('AP 1'))
    rerender(card(null))
    tick(100)
    rerender(card('AP 2'))
    tick(1000)
    expect(screen.queryByText('AP 1')).toBeNull()
    expect(screen.getByText('AP 2').closest('[inert]')).toBeNull()
  })
})
