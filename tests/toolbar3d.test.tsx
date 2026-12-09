// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import Toolbar from '../src/components/Toolbar'
import { useEditor } from '../src/editorStore'
import { useEdit3d } from '../src/components/twin3dEdit'

afterEach(() => { cleanup(); useEdit3d.setState({ on: false }) })

describe('dok editor saat 3D', () => {
  it('2D menampilkan alat gambar, 3D hanya pilih/perangkat/kabel/ukur/pin', () => {
    useEditor.setState({ editing: true, tool: 'select', mode: 'rooms', selectedIds: [] })
    render(<Toolbar side="bottom" />)
    expect(screen.queryByRole('button', { name: /Ruangan/ })).not.toBeNull()
    cleanup()
    useEdit3d.setState({ on: true })
    render(<Toolbar side="bottom" />)
    expect(screen.queryByRole('button', { name: /Ruangan/ })).toBeNull()
    for (const n of [/Pilih/, /Perangkat/, /Kabel/]) expect(screen.queryAllByRole('button', { name: n }).length).toBeGreaterThan(0)
  })
})
