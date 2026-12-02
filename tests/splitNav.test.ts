import { describe, expect, it } from 'vitest'
import { navAction, stepId } from '../src/splitNav'

describe('navAction (papan ketik daftar-detail)', () => {
  it('j/k dan panah menggeser, Home/End melompat, Enter membuka, Esc menutup', () => {
    expect(navAction({ key: 'j' })).toBe('next')
    expect(navAction({ key: 'ArrowDown' })).toBe('next')
    expect(navAction({ key: 'k' })).toBe('prev')
    expect(navAction({ key: 'ArrowUp' })).toBe('prev')
    expect(navAction({ key: 'Home' })).toBe('first')
    expect(navAction({ key: 'End' })).toBe('last')
    expect(navAction({ key: 'Enter' })).toBe('open')
    expect(navAction({ key: 'Escape' })).toBe('clear')
  })

  it('mengabaikan tombol lain dan kombinasi Ctrl/Cmd/Alt (pintasan peramban dan Ctrl+K)', () => {
    expect(navAction({ key: 'x' })).toBeNull()
    expect(navAction({ key: 'Tab' })).toBeNull()
    expect(navAction({ key: 'j', ctrlKey: true })).toBeNull()
    expect(navAction({ key: 'k', metaKey: true })).toBeNull()
    expect(navAction({ key: 'ArrowDown', altKey: true })).toBeNull()
  })
})

describe('stepId', () => {
  const ids = ['a', 'b', 'c']

  it('next/prev bergeser satu dan berhenti di ujung (tanpa memutar)', () => {
    expect(stepId(ids, 'a', 'next')).toBe('b')
    expect(stepId(ids, 'c', 'next')).toBe('c')
    expect(stepId(ids, 'b', 'prev')).toBe('a')
    expect(stepId(ids, 'a', 'prev')).toBe('a')
  })

  it('first/last tidak bergantung pada kursor', () => {
    expect(stepId(ids, 'b', 'first')).toBe('a')
    expect(stepId(ids, null, 'last')).toBe('c')
  })

  it('tanpa kursor (atau kursor terfilter keluar): next ke baris pertama, prev ke terakhir', () => {
    expect(stepId(ids, null, 'next')).toBe('a')
    expect(stepId(ids, 'zzz', 'next')).toBe('a')
    expect(stepId(ids, null, 'prev')).toBe('c')
  })

  it('daftar kosong atau aksi non-gerak menghasilkan null', () => {
    expect(stepId([], 'a', 'next')).toBeNull()
    expect(stepId(ids, 'a', 'open')).toBeNull()
    expect(stepId(ids, 'a', 'clear')).toBeNull()
  })
})
