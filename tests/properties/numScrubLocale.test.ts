import { parseNumScrub } from '../../src/components/editor/kit/NumScrub'

describe('NumScrub Indonesian locale parsing', () => {
  it('parses Indonesian thousands separator without decimal comma', () => {
    expect(parseNumScrub('2.000')).toBe(2000)
    expect(parseNumScrub('12.500')).toBe(12500)
    expect(parseNumScrub('1.234.567')).toBe(1234567)
    expect(parseNumScrub('-2.000')).toBe(-2000)
  })

  it('parses Indonesian thousands and decimal comma', () => {
    expect(parseNumScrub('1.234,5')).toBe(1234.5)
    expect(parseNumScrub('2.000,25')).toBe(2000.25)
    expect(parseNumScrub('12,5')).toBe(12.5)
  })

  it('preserves standard decimal numbers and rejects invalid input', () => {
    expect(parseNumScrub('1234.5')).toBe(1234.5)
    expect(parseNumScrub('12.34')).toBe(12.34)
    expect(parseNumScrub('1.2345')).toBe(1.2345)
    expect(parseNumScrub('0')).toBe(0)
    expect(parseNumScrub('')).toBeNaN()
    expect(parseNumScrub('   ')).toBeNaN()
    expect(parseNumScrub('abc')).toBeNaN()
  })
})
