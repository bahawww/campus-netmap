// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rectAround } from '../../src/geo'

vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
vi.mock('../../src/components/MapView', () => ({ default: () => null }))

const { useDataStore } = await import('../../src/dataStore')
const { maps, provider, ydoc } = await import('../../src/collab')
const { default: DigitalTwin } = await import('../../src/screens/DigitalTwin')

provider.synced = true
provider.disconnect()

afterEach(cleanup)

describe('regresi UI bug terdahulu', () => {
  it('81d712c: guard gedung kosong di DigitalTwin menampilkan ajakan buat gedung tanpa crash dan tombolnya menambah gedung', async () => {
    ydoc.transact(() => {
      ;(maps.buildings as never as Map<string, unknown>).set('b0', {
        id: 'b0',
        name: 'G0',
        center: [110.43, -7.05],
        outline: rectAround([110.43, -7.05], 30, 30),
        zoom: 19,
        floors: [{ level: 0, name: 'L1' }],
      })
    }, 'seed')
    await useDataStore.getState().load()
    useDataStore.getState().removeBuilding('b0')
    expect(useDataStore.getState().data?.buildings).toEqual([])

    render(<DigitalTwin />)
    expect(screen.getByText('Belum ada gedung')).toBeTruthy()
    const btn = screen.getByRole('button', { name: 'Buat gedung' })
    fireEvent.click(btn)
    expect(useDataStore.getState().data?.buildings.length).toBe(1)
  })
})
