/** @jest-environment @happy-dom/jest-environment */
import { registerOfflinePwa } from '../src/offlinePwa'

it('service worker tetap terdaftar bila event load sudah lewat', () => {
  const env = process.env as Record<string, string | undefined>
  const before = env.NODE_ENV
  const register = jest.fn(async () => undefined)
  Object.defineProperty(navigator, 'serviceWorker', { value: { register }, configurable: true })
  Object.defineProperty(document, 'readyState', { value: 'complete', configurable: true })
  env.NODE_ENV = 'production'
  try { registerOfflinePwa() } finally { env.NODE_ENV = before }
  expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' })
})
