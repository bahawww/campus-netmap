// Generasi cache laporan SLA. Modul terpisah supaya monitor/maintenance bisa membatalkan cache tanpa impor siklus ke sla.ts.
let gen = 0
const json = new Map<string, string>()
const stale = new Map<string, string>()
const listeners: Array<() => void> = []

const logicalKey = (key: string) => key.slice(0, key.lastIndexOf('\0'))

export const slaCacheGeneration = () => gen

export function onSlaCacheInvalidate(fn: () => void) {
  listeners.push(fn)
}

export function invalidateSlaCache() {
  stale.clear()
  for (const [k, v] of json) stale.set(logicalKey(k), v)
  gen++
  json.clear()
  for (const fn of listeners) fn()
}

export function slaCacheGet(key: string) {
  return json.get(key)
}

export function slaCacheGetStale(key: string) {
  return stale.get(logicalKey(key))
}

export function slaCacheSet(key: string, body: string) {
  json.set(key, body)
  stale.set(logicalKey(key), body)
}
