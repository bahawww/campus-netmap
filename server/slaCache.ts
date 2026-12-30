// Generasi cache laporan SLA. Modul terpisah supaya monitor/maintenance bisa membatalkan cache tanpa impor siklus ke sla.ts.
let gen = 0
const json = new Map<string, string>()

export const slaCacheGeneration = () => gen

export function invalidateSlaCache() {
  gen++
  json.clear()
}

export function slaCacheGet(key: string) {
  return json.get(key)
}

export function slaCacheSet(key: string, body: string) {
  json.set(key, body)
}
