// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tests/ui/ (label wajib "Wajib" pada TextInput src/ui)
// Bukti string bawaan Astryx tampil Bahasa Indonesia lewat provider id-ID, bukan Inggris.
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { InternationalizationProvider } from '@astryxdesign/core/i18n'
import { TextInput } from '@astryxdesign/core/TextInput'
import { DateTimeInput } from '@astryxdesign/core/DateTimeInput'
import { idID } from '../src/astryx-id'

afterEach(() => { cleanup() })

const wrap = (ui: React.ReactNode) => (
  <InternationalizationProvider locale="id-ID" messages={{ 'id-ID': idID }}>{ui}</InternationalizationProvider>
)

describe('katalog id-ID untuk Astryx', () => {
  it('label wajib memakai "Wajib", bukan "Required"', () => {
    render(wrap(<TextInput label="Nama" isRequired />))
    expect(screen.getByText(/Wajib/)).toBeTruthy()
    expect(screen.queryByText(/Required/)).toBeNull()
  })

  it('input tanggal dan waktu memakai format Indonesia', () => {
    render(wrap(<DateTimeInput label="Jadwal" value="2026-12-03T18:05:00" />))
    const values = [...document.querySelectorAll('input')].map((i) => i.value)
    expect(values).toContain('3 Desember 2026')
    expect(values).toContain('18.05')
  })
})
