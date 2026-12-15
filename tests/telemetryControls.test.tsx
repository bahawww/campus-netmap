// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TelemetryControls } from '../src/components/TelemetryControls'
import { Twin3dControls } from '../src/components/twin3dControls'
import { useColorMode } from '../src/telemetry'
import { useTheme } from '../src/theme'

beforeEach(() => {
  useColorMode.setState({ mode: 'status' })
  useTheme.setState({ mode: 'light', dark: false })
})

afterEach(cleanup)

describe('TelemetryControls & Twin3dControls', () => {
  it('menampilkan 4 mode warna dan memperbarui legenda saat mode diganti', () => {
    render(<TelemetryControls />)
    expect(screen.getByRole('radiogroup', { name: 'Mode warna telemetri' })).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Status' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByText('Peringatan')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: 'Utilisasi' }))
    expect(useColorMode.getState().mode).toBe('util')
    expect(screen.getByText('0%')).toBeTruthy()
    expect(screen.getByText('100%')).toBeTruthy()
    expect(screen.getByText('Tanpa data')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: 'Latensi' }))
    expect(useColorMode.getState().mode).toBe('latency')
    expect(screen.getByText('0 ms')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: 'Jenis' }))
    expect(useColorMode.getState().mode).toBe('kind')
    expect(screen.getByText('Backbone / Router')).toBeTruthy()
    expect(screen.getByText('UTP')).toBeTruthy()
  })

  it('Twin3dControls memuat pemilih warna & legenda yang tersinkron dengan kontrol 2D (satu sumber kebenaran)', () => {
    render(
      <>
        <Twin3dControls
          defaultOpen
          mode="terurai"
          onMode={vi.fn()}
          explode={1}
          onExplode={vi.fn()}
          bookmarks={[]}
          onSave={vi.fn()}
          onGo={vi.fn()}
          onRemove={vi.fn()}
          orbiting={false}
          onOrbit={vi.fn()}
        />
        <TelemetryControls />
      </>,
    )
    const utilButtons = screen.getAllByRole('radio', { name: 'Utilisasi' })
    expect(utilButtons).toHaveLength(2)
    fireEvent.click(utilButtons[0])
    expect(utilButtons[0].getAttribute('aria-checked')).toBe('true')
    expect(utilButtons[1].getAttribute('aria-checked')).toBe('true')
    expect(useColorMode.getState().mode).toBe('util')
  })

  it('merender legenda tanpa error di tema gelap', () => {
    useTheme.setState({ mode: 'dark', dark: true })
    useColorMode.setState({ mode: 'util' })
    render(<TelemetryControls compact />)
    expect(screen.getByLabelText('Legenda warna telemetri')).toBeTruthy()
    expect(screen.getByText('0%')).toBeTruthy()
  })
})
