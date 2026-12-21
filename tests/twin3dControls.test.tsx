/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal, unstubAllGlobals } from './helpers/jestCompat'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Twin3dControls } from '../src/components/twin3dControls'
import { DEFAULT_SECTION } from '../src/components/twin3dSection'

const stubMobile = (mobile: boolean) => {
  stubGlobal('matchMedia', (q: string) => ({
    matches: q === '(max-width: 700px)' && mobile,
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

afterEach(() => {
  cleanup()
  unstubAllGlobals()
})

describe('Twin3dControls bidang potong 3D', () => {
  const baseProps = {
    mode: 'terurai' as const,
    onMode: jest.fn(),
    explode: 1,
    onExplode: jest.fn(),
    bookmarks: [],
    onSave: jest.fn(),
    onGo: jest.fn(),
    onRemove: jest.fn(),
    orbiting: false,
    onOrbit: jest.fn(),
  }

  it('menampilkan tombol Bidang potong dan memicu perubahan state saat diklik', () => {
    const onSection = jest.fn()
    render(<Twin3dControls {...baseProps} defaultOpen section={DEFAULT_SECTION} onSection={onSection} />)
    const btn = screen.getByRole('button', { name: 'Bidang potong' })
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(btn)
    expect(onSection).toHaveBeenCalledWith({ ...DEFAULT_SECTION, active: true })
    cleanup()
  })

  it('saat aktif, menampilkan kontrol Kotak, Reset, dan slider sumbu X/Y/Z', () => {
    const onSection = jest.fn()
    const onReset = jest.fn()
    render(
      <Twin3dControls
        defaultOpen
        {...baseProps}
        section={{ ...DEFAULT_SECTION, active: true, box: true }}
        onSection={onSection}
        onResetSection={onReset}
      />,
    )
    expect(screen.getByRole('group', { name: 'Bidang potong 3D' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Kotak' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Potong sumbu Z' }))
    expect(onSection).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(onReset).toHaveBeenCalledTimes(1)
    cleanup()
  })
})

describe('Twin3dControls tombol Ukur 3D', () => {
  it('merender tombol Ukur 3D dengan status aria-pressed dan memanggil onRuler saat diklik', () => {
    const onRuler = jest.fn()
    const { rerender } = render(
      <Twin3dControls
        defaultOpen
        mode="terurai"
        onMode={() => {}}
        explode={1}
        onExplode={() => {}}
        bookmarks={[]}
        onSave={() => {}}
        onGo={() => {}}
        onRemove={() => {}}
        orbiting={false}
        onOrbit={() => {}}
        rulerActive={false}
        onRuler={onRuler}
      />,
    )
    const btn = screen.getByRole('button', { name: 'Ukur 3D' })
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(btn)
    expect(onRuler).toHaveBeenCalledTimes(1)

    rerender(
      <Twin3dControls
        defaultOpen
        mode="terurai"
        onMode={() => {}}
        explode={1}
        onExplode={() => {}}
        bookmarks={[]}
        onSave={() => {}}
        onGo={() => {}}
        onRemove={() => {}}
        orbiting={false}
        onOrbit={() => {}}
        rulerActive={true}
        onRuler={onRuler}
      />,
    )
    expect(screen.getByRole('button', { name: 'Ukur 3D' }).getAttribute('aria-pressed')).toBe('true')
    cleanup()
  })
})

describe('Twin3dControls lipat desktop & bottom sheet mobile', () => {
  const baseProps = {
    mode: 'terurai' as const,
    onMode: jest.fn(),
    explode: 1,
    onExplode: jest.fn(),
    bookmarks: [],
    onSave: jest.fn(),
    onGo: jest.fn(),
    onRemove: jest.fn(),
    orbiting: false,
    onOrbit: jest.fn(),
  }

  it('di mobile mulai terlipat, bisa dibuka dan ditutup kembali', () => {
    stubMobile(true)
    render(<Twin3dControls {...baseProps} />)
    const openBtn = screen.getByRole('button', { name: 'Kontrol 3D' })
    expect(openBtn.getAttribute('aria-expanded')).toBe('false')
    expect(openBtn.className).toContain('top-16')
    expect(openBtn.className).toContain('right-4')
    expect(screen.queryByRole('group', { name: 'Kontrol 3D' })).toBeNull()

    fireEvent.click(openBtn)
    expect(screen.getByRole('group', { name: 'Kontrol 3D' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Tutup kontrol 3D' }))
    expect(screen.getByRole('button', { name: 'Kontrol 3D' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('group', { name: 'Kontrol 3D' })).toBeNull()
  })

  it('di mobile klik Putar 360 atau Ukur 3D otomatis menutup sheet setelah memicu callback', () => {
    stubMobile(true)
    const onOrbit = jest.fn()
    const onRuler = jest.fn()
    render(<Twin3dControls {...baseProps} onOrbit={onOrbit} rulerActive={false} onRuler={onRuler} />)

    fireEvent.click(screen.getByRole('button', { name: 'Kontrol 3D' }))
    fireEvent.click(screen.getByRole('button', { name: 'Putar 360' }))
    expect(onOrbit).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('group', { name: 'Kontrol 3D' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Kontrol 3D' }))
    fireEvent.click(screen.getByRole('button', { name: 'Ukur 3D' }))
    expect(onRuler).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('group', { name: 'Kontrol 3D' })).toBeNull()
  })

  it('di desktop mulai terlipat (tidak menutupi gedung), bisa dibuka, dilipat ke tombol pil, dan dibuka lagi', () => {
    stubMobile(false)
    render(<Twin3dControls {...baseProps} />)
    expect(screen.queryByRole('group', { name: 'Kontrol 3D' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Kontrol 3D' }))
    expect(screen.getByRole('group', { name: 'Kontrol 3D' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Tutup kontrol 3D' }))
    expect(screen.queryByRole('group', { name: 'Kontrol 3D' })).toBeNull()
    const pil = screen.getByRole('button', { name: 'Kontrol 3D' })
    expect(pil.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(pil)
    expect(screen.getByRole('group', { name: 'Kontrol 3D' })).toBeTruthy()
  })

  it('menampilkan tombol Tur insiden dan auto-tutup sheet mobile saat mulai tur', () => {
    const onTour = jest.fn()
    stubMobile(false)
    const { rerender } = render(<Twin3dControls {...baseProps} incidentCount={3} tourActive={false} onTour={onTour} />)
    fireEvent.click(screen.getByRole('button', { name: 'Kontrol 3D' }))
    const btn = screen.getByRole('button', { name: 'Tur insiden, 3 perangkat' })
    expect(btn.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(btn)
    expect(onTour).toHaveBeenCalledTimes(1)

    rerender(<Twin3dControls {...baseProps} incidentCount={3} tourActive={true} onTour={onTour} />)
    const stopBtn = screen.getByRole('button', { name: 'Hentikan tur' })
    expect(stopBtn.getAttribute('aria-pressed')).toBe('true')
    cleanup()

    stubMobile(true)
    const onTourMob = jest.fn()
    render(<Twin3dControls {...baseProps} incidentCount={2} tourActive={false} onTour={onTourMob} />)
    fireEvent.click(screen.getByRole('button', { name: 'Kontrol 3D' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tur insiden, 2 perangkat' }))
    expect(onTourMob).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('group', { name: 'Kontrol 3D' })).toBeNull()
  })
})
