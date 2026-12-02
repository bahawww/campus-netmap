// Penomoran massal: urutan baca denah + pola nama. Murni (tanpa store) supaya bisa diuji langsung.
import { mPerDeg, type Pt } from './geo'

// Baris = pusat yang selisih lintang < rowTolM meter. Pembanding baris pakai item pertama baris (bukan item sebelumnya) supaya jitter tidak berantai.
export function readingOrder(items: { id: string; c: Pt }[], rowTolM = 2): string[] {
  const rows: { id: string; c: Pt }[][] = []
  for (const it of [...items].sort((a, b) => b.c[1] - a.c[1])) {
    const row = rows.at(-1)
    if (row && (row[0].c[1] - it.c[1]) * mPerDeg(row[0].c[1]).y < rowTolM) row.push(it)
    else rows.push([it])
  }
  return rows.flatMap((r) => [...r].sort((a, b) => a.c[0] - b.c[0]).map((x) => x.id))
}

export interface NumberCtx { level: number; floor: string; building: string }

// Token: {n} angka, {nn}/{nnn} angka ber-nol-depan, {l} nomor lantai (mulai 1), {lantai}/{gedung} nama. Token tak dikenal dibiarkan.
export function formatPattern(pattern: string, i: number, ctx: NumberCtx): string {
  return pattern.replace(/\{(nnn|nn|n|lantai|gedung|l)\}/g, (_, t: string) => {
    switch (t) {
      case 'n': return String(i)
      case 'nn': return String(i).padStart(2, '0')
      case 'nnn': return String(i).padStart(3, '0')
      case 'l': return String(ctx.level + 1)
      case 'lantai': return ctx.floor
      default: return ctx.building
    }
  })
}

export interface PlanItem { id: string; next: string }

export function planNumbering(ids: string[], o: { pattern: string; start: number; step: number; ctx: NumberCtx }): PlanItem[] {
  return ids.map((id, k) => ({ id, next: formatPattern(o.pattern, o.start + k * o.step, o.ctx) }))
}

// Nilai yang bentrok: sama dengan nilai objek lain di lantai (existing, tanpa objek yang sedang diberi nomor) atau dengan nilai lain di rencana
export function duplicates(plan: PlanItem[], existingValuesOnFloor: Iterable<string>): Set<string> {
  const taken = new Set(existingValuesOnFloor)
  const seen = new Set<string>()
  const dup = new Set<string>()
  for (const { next } of plan) {
    if (taken.has(next) || seen.has(next)) dup.add(next)
    seen.add(next)
  }
  return dup
}
