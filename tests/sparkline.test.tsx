/** @jest-environment @happy-dom/jest-environment */
import { render } from '@testing-library/react'
import { Sparkline } from '../src/formwork/Sparkline'

const points = (values: number[]) => render(<Sparkline values={values} label="t" width={72} height={28} />).container.querySelector('polyline')!.getAttribute('points')

it('Sparkline: min di bawah, maks di atas, margin 3; deret datar di tengah', () => {
  expect(points([0, 10])).toBe('3,25 69,3')
  expect(points([5, 5])).toBe('3,14 69,14')
})
