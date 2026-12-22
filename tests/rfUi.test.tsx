/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { press } from './ui/press'
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { useDataStore } = require('../src/dataStore')
const { DeviceInspector } = require('../src/components/inspectors')
afterEach(cleanup)

describe('UI RF di inspektur perangkat', () => {
  it('DeviceInspector untuk AP menampilkan pilihan pita frekuensi & kanal dan memanggil updateDevice', async () => {
    const dev = {
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [110.43, -7.05] },
      properties: { id: 'ap-test', building: 'b1', level: 0, type: 'ap' as const, name: 'AP-1', ip: '10.0.1.10', status: 'up' as const, room: 'R1' },
    }
    const updateSpy = jest.fn()
    useDataStore.setState({
      data: {
        buildings: [{ id: 'b1', name: 'B1', center: [110.43, -7.05], zoom: 19, outline: [[110.429, -7.051], [110.431, -7.051], [110.431, -7.049], [110.429, -7.049]], floors: [{ level: 0, name: 'L1' }] }],
        rooms: { type: 'FeatureCollection', features: [] },
        devices: { type: 'FeatureCollection', features: [dev] },
        links: [],
        doors: { type: 'FeatureCollection', features: [] },
      },
      updateDevice: updateSpy,
    })

    render(<DeviceInspector dev={dev} />)
    const chanInput = screen.getByLabelText('Kanal') as HTMLInputElement

    press(screen.getByRole('combobox', { name: 'Pita frekuensi' }))
    press(await screen.findByRole('option', { name: '5 GHz' }))
    fireEvent.change(chanInput, { target: { value: '36' } })

    expect(updateSpy).toHaveBeenCalledWith('ap-test', { band: '5' })
    expect(updateSpy).toHaveBeenCalledWith('ap-test', { channel: 36 })
  })
})
