import { describe, expect, it } from 'vitest'
import { dataBasi, rotasiDetik } from '../src/kiosk'

describe('rotasiDetik', () => {
  it('bawaan 30 bila kosong atau tidak valid', () => {
    expect(rotasiDetik('')).toBe(30)
    expect(rotasiDetik('?rotasi=abc')).toBe(30)
    expect(rotasiDetik('?rotasi=0')).toBe(30)
    expect(rotasiDetik('?rotasi=-5')).toBe(30)
  })
  it('memakai nilai dan membatasi rentang', () => {
    expect(rotasiDetik('?rotasi=45')).toBe(45)
    expect(rotasiDetik('?rotasi=1')).toBe(5)
    expect(rotasiDetik('?rotasi=99999')).toBe(3600)
  })
})

describe('dataBasi', () => {
  it('basi bila belum pernah diperbarui', () => expect(dataBasi(undefined, 1000, 10_000)).toBe(true))
  it('segar sampai 3x interval, basi sesudahnya', () => {
    expect(dataBasi(1, 30_001, 10_000)).toBe(false)
    expect(dataBasi(1, 30_002, 10_000)).toBe(true)
  })
})
