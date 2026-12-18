/** @jest-environment @happy-dom/jest-environment */
// Tombol "Perlu perhatian" di Ringkasan harus menyebut nama perangkatnya untuk pembaca layar.
import { cleanup, render, screen } from '@testing-library/react'
jest.mock('../src/overviewHooks', () => ({
  useOverview: () => ({
    counts: { up: 1, down: 1, monitored: 2, total: 2 },
    attention: [
      { id: 'a1', name: 'Router Core 1', building: 'Gedung A', level: 'down', detail: '', href: '/alarm', action: 'Buka alarm' },
      { id: 'a2', name: 'AP Lantai 2', building: 'Gedung B', level: 'latency', detail: '120 ms', href: '/perangkat/ap2', action: 'Buka detail' },
    ],
  }),
}))
jest.mock('../src/metrics/client', () => ({ useMetrics: (sel: (s: { summary: null }) => unknown) => sel({ summary: null }) }))
const { AttentionPanel } = require('../src/screens/Overview')
afterEach(cleanup)

describe('Ringkasan: nama aksesibel tombol perhatian', () => {
  it('tombol Buka alarm dan Buka detail menyebut nama perangkat', () => {
    render(<AttentionPanel />)
    expect(screen.getByRole('link', { name: 'Buka alarm Router Core 1' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Buka detail AP Lantai 2' })).toBeTruthy()
  })
})
