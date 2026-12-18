// Pengganti helper Vitest yang tidak punya padanan di Jest: stubGlobal/unstubAllGlobals dan waitFor (poll sampai callback lolos).
const stubbed = new Map<PropertyKey, PropertyDescriptor | undefined>()

export function stubGlobal(name: PropertyKey, value: unknown): void {
  if (!stubbed.has(name)) stubbed.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
  // Di Vitest stub `location` hanya menimpa global Node; WebSocket happy-dom tetap memakai URL window-nya. Di Jest global = window,
  // jadi stub tanpa href diberi href dari protocol + host supaya happy-dom bisa membentuk URL.
  if (name === 'location' && value && typeof value === 'object' && !('href' in value)) {
    const v = value as { protocol?: string; host?: string }
    value = { ...v, href: `${v.protocol ?? 'http:'}//${v.host ?? 'localhost'}/` }
  }
  Object.defineProperty(globalThis, name, { value, writable: true, configurable: true, enumerable: true })
}

export function unstubAllGlobals(): void {
  for (const [name, desc] of stubbed) {
    if (desc) Object.defineProperty(globalThis, name, desc)
    else delete (globalThis as Record<PropertyKey, unknown>)[name]
  }
  stubbed.clear()
}

// Timer asli diambil saat modul dimuat, supaya waitFor tetap jalan walau fake timers aktif (sama seperti vi.waitFor).
const realSetTimeout = globalThis.setTimeout
type WaitOpts = number | { timeout?: number; interval?: number }

export async function waitFor<T>(cb: () => T | Promise<T>, opts: WaitOpts = {}): Promise<T> {
  const { timeout = 1000, interval = 50 } = typeof opts === 'number' ? { timeout: opts } : opts
  const tries = Math.max(1, Math.ceil(timeout / interval))
  let last: unknown
  for (let i = 0; i <= tries; i++) {
    try { return await cb() } catch (e) { last = e }
    await new Promise((r) => realSetTimeout(r, interval))
  }
  throw last
}
