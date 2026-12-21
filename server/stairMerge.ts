// Tangga yang digambar terpotong-potong: satu lajur tangga (salinan multi-lantai) + "Bordes" yang digambar sebagai tangga satu lantai
// di ujungnya (pola di GKT dan MST data awal). Rumus tangga pintar lalu menjejalkan 21 tanjakan ke satu lajur sempit (U mini 2 × 0,8 m)
// dan bordesnya tidak tergambar sama sekali, jadi tangga tampak janggal di 2D dan 3D.
// Di sini potongan yang menempel dirakit menjadi satu jejak tangga semu (tanpa menulis data): kotak pembungkus lajur + bordes,
// lajur yang digambar tetap lajur pertama (naik menjauhi bordes), bordes di ujung belokan.
// Hanya dipakai bila hasilnya lebih nyaman (kelas fit lebih baik) daripada lajur sendiri, jadi tangga yang sudah benar tidak berubah.
// Fungsi murni, dipakai editor (src/stairs.ts) dan validator/MCP (server/mcpMap.ts) supaya keduanya sama.
import { stairLayout, type StairFit, type StairPref } from './stairCalc.ts'

export type Pt = [number, number]
const M_PER_DEG_LAT = 110574
const M_PER_DEG_LNG = 111320
const mPerDeg = (lat: number) => ({ x: M_PER_DEG_LNG * Math.cos((lat * Math.PI) / 180), y: M_PER_DEG_LAT })

// Kotak terorientasi (sama dengan orientedBox di src/geo.ts)
function orientedBox(ring: Pt[]): Pt[] {
  const m = mPerDeg(ring[0][1]), o = ring[0]
  const M = (p: Pt): Pt => [(p[0] - o[0]) * m.x, (p[1] - o[1]) * m.y]
  let th = 0, best = -1
  ring.forEach((p, i) => { const a = M(p), c = M(ring[(i + 1) % ring.length]), l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > best) { best = l; th = Math.atan2(c[1] - a[1], c[0] - a[0]) } })
  const c = Math.cos(th), s = Math.sin(th)
  const uv = ring.map((p) => { const q = M(p); return [q[0] * c + q[1] * s, -q[0] * s + q[1] * c] })
  const [u0, u1, v0, v1] = [Math.min(...uv.map((x) => x[0])), Math.max(...uv.map((x) => x[0])), Math.min(...uv.map((x) => x[1])), Math.max(...uv.map((x) => x[1]))]
  const back = (u: number, v: number): Pt => [o[0] + (u * c - v * s) / m.x, o[1] + (u * s + v * c) / m.y]
  return [back(u0, v0), back(u1, v0), back(u1, v1), back(u0, v1)]
}
// Rel kiri & kanan [ujung bawah, ujung atas] (sama dengan stairRails di src/geo.ts)
export function railsOf(ring: Pt[], axis?: unknown, rev?: unknown): [Pt[], Pt[]] {
  const r = ring.length === 4 ? ring : orientedBox(ring)
  const m = mPerDeg(r[0][1])
  const len = (a: Pt, b: Pt) => Math.hypot((b[0] - a[0]) * m.x, (b[1] - a[1]) * m.y)
  const long = len(r[0], r[1]) >= len(r[1], r[2])
  const [L, R]: [Pt[], Pt[]] = long !== !!axis ? [[r[0], r[1]], [r[3], r[2]]] : [[r[1], r[2]], [r[0], r[3]]]
  return rev ? [[L[1], L[0]], [R[1], R[0]]] : [L, R]
}
const openRing = (ring: Pt[]) => (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring)
const areaM2 = (pts: [number, number][]) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)) / 2

export interface StairPieceIn {
  id: string; stair: string; building: string; level: number; ring: Pt[]
  shape?: unknown; ramp?: unknown; axis?: unknown; rev?: unknown
}
// Jejak semu satu tangga: ring 4 titik [bawah·lajur1, atas·lajur1, atas·lajur2, bawah·lajur2]; axis seperti di properti tangga
// shape/well: tangga yang dirakit dari beberapa lajur (pola B) selalu U dengan celah tengah selebar yang digambar
export interface StairFootprint { ring: Pt[]; axis?: true; shape?: 'u' | 'landing'; well?: number }
export interface StairAssembly {
  fp: Map<string, StairFootprint> // id tangga (stair) → jejak semu, untuk semua salinannya
  absorbed: Map<string, string> // id ruangan potongan → id tangga yang menyerapnya (tidak digambar sendiri di 2D/3D, tanpa peringatan)
  below: Map<string, number> // id ruangan → lantai bawah pengganti (tangga lanjutan pola C: lubang pelat + panah TURUN di salinan ini)
}

const GAP = 0.3 // m: potongan dianggap menempel bila celahnya ≤ 30 cm
const RANK: Record<StairFit, number> = { ok: 0, compact: 1, tight: 2 }
const prefOf = (s: unknown): StairPref => (s === 'straight' || s === 'landing' || s === 'u' ? s : 'auto')

/**
 * Rakit tangga terpotong. `rise(building, a, b)` = beda tinggi lantai a dan b (m).
 * Lajur = tangga dengan salinan di ≥ 2 lantai. Potongan = tangga dengan salinan di satu lantai saja, di lantai yang dilalui lajur,
 * menempel ke jejak lajur, dan kira-kira sejajar (luasnya ≥ 80% kotak pembungkusnya di sumbu lajur).
 */
export function assembleStairs(pieces: StairPieceIn[], rise: (building: string, a: number, b: number) => number): StairAssembly {
  const groups = new Map<string, StairPieceIn[]>()
  for (const p of pieces) groups.set(p.stair, [...(groups.get(p.stair) ?? []), p])
  const levelsOf = (g: StairPieceIn[]) => [...new Set(g.map((x) => x.level))].sort((a, b) => a - b)
  const singles = [...groups.values()].filter((g) => levelsOf(g).length === 1).flat().sort((a, b) => a.id.localeCompare(b.id))
  const out: StairAssembly = { fp: new Map(), absorbed: new Map(), below: new Map() }
  for (const [sid, g] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    const levels = levelsOf(g)
    if (levels.length < 2) continue
    const base = [...g].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))[0]
    const ring = openRing(base.ring)
    if (ring.length < 3) continue
    const [[l0, l1], [r0]] = railsOf(ring, base.axis, base.rev)
    const m = mPerDeg(l0[1])
    const M = (p: Pt): [number, number] => [(p[0] - l0[0]) * m.x, (p[1] - l0[1]) * m.y]
    const a = M(l1), b = M(r0), len = Math.hypot(a[0], a[1]), wid = Math.hypot(b[0], b[1])
    if (!(len > 0.3 && wid > 0.3)) continue
    const eu: [number, number] = [a[0] / len, a[1] / len], ev: [number, number] = [b[0] / wid, b[1] / wid]
    const uv = (p: Pt): [number, number] => { const q = M(p); return [q[0] * eu[0] + q[1] * eu[1], q[0] * ev[0] + q[1] * ev[1]] }
    const box = { u0: 0, u1: len, v0: 0, v1: wid }
    const took: StairPieceIn[] = []
    for (const s of singles) {
      if (s.building !== base.building || !levels.includes(s.level) || out.absorbed.has(s.id)) continue
      const pr = openRing(s.ring)
      if (pr.length < 3) continue
      const q = pr.map(uv)
      const pb = { u0: Math.min(...q.map((x) => x[0])), u1: Math.max(...q.map((x) => x[0])), v0: Math.min(...q.map((x) => x[1])), v1: Math.max(...q.map((x) => x[1])) }
      const touch = pb.u0 <= len + GAP && pb.u1 >= -GAP && pb.v0 <= wid + GAP && pb.v1 >= -GAP
      const pBoxA = (pb.u1 - pb.u0) * (pb.v1 - pb.v0)
      const aligned = pBoxA > 1e-6 && areaM2(q) >= 0.8 * pBoxA
      if (!touch || !aligned) continue
      took.push(s)
      box.u0 = Math.min(box.u0, pb.u0); box.u1 = Math.max(box.u1, pb.u1); box.v0 = Math.min(box.v0, pb.v0); box.v1 = Math.max(box.v1, pb.v1)
    }
    if (!took.length) continue
    const L = box.u1 - box.u0, W = box.v1 - box.v0
    if (L * W > 4 * len * wid) continue // terlalu besar untuk satu tangga: bukan bordes lajur ini
    const h = rise(base.building, levels[0], levels[1])
    if (!(h > 0)) continue
    const pref = prefOf(base.shape), ramp = !!base.ramp
    const before = stairLayout(len, wid, h, pref, ramp), after = stairLayout(L, W, h, pref, ramp)
    if (RANK[after.fit] >= RANK[before.fit]) continue // tidak lebih nyaman: biarkan seperti digambar
    // Bordes di ujung yang paling banyak bertambah; lajur pertama di sisi lajur yang digambar
    const atTop = box.u1 - len >= -box.u0
    const sideV = box.v1 - wid >= -box.v0
    const [ua, ub] = atTop ? [box.u0, box.u1] : [box.u1, box.u0]
    const [va, vb] = sideV ? [box.v0, box.v1] : [box.v1, box.v0]
    const P = (u: number, v: number): Pt => [l0[0] + (u * eu[0] + v * ev[0]) / m.x, l0[1] + (u * eu[1] + v * ev[1]) / m.y]
    out.fp.set(sid, { ring: [P(ua, va), P(ub, va), P(ub, vb), P(ua, vb)], ...(L < W ? { axis: true as const } : {}) })
    for (const s of took) out.absorbed.set(s.id, sid)
  }
  assembleCores(groups, levelsOf, rise, out)
  assemblePairs(groups, levelsOf, rise, out)
  dedupe(groups, levelsOf, out)
  return out
}

// Tangga yang digambar dua kali (rentang lantai bertumpuk, mis. "Lantai 5–6" di [4,5,6] dan [5,6]) dengan jejak sama:
// di satu lantai cukup satu yang digambar (dua tangga identik = muka 3D berkedip). Yang dirakit menang, lalu id terkecil.
function dedupe(groups: Map<string, StairPieceIn[]>, levelsOf: (g: StairPieceIn[]) => number[], out: StairAssembly) {
  type C = { id: string; sid: string; key: string; b: number[]; fp: boolean; low: boolean }
  const all: C[] = []
  for (const [sid, g] of groups) {
    const lv = levelsOf(g)
    if (lv.length < 2) continue
    for (const c of g) {
      if (out.absorbed.has(c.id)) continue
      const ring = out.fp.get(sid)?.ring ?? openRing(c.ring)
      if (ring.length < 3) continue
      const m = mPerDeg(ring[0][1])
      const xs = ring.map((p) => p[0] * m.x), ys = ring.map((p) => p[1] * m.y)
      all.push({ id: c.id, sid, key: `${c.building}|${c.level}|${lv.find((x) => x > c.level) ?? ''}`, low: lv.some((x) => x < c.level), b: [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], fp: out.fp.has(sid) })
    }
  }
  // yang punya lantai di bawah menang (lubang pelat di lantai ini tetap ada)
  all.sort((a, z) => Number(z.fp) - Number(a.fp) || Number(z.low) - Number(a.low) || a.sid.localeCompare(z.sid) || a.id.localeCompare(z.id))
  const kept = new Map<string, C[]>()
  for (const c of all) {
    const ks = kept.get(c.key) ?? []
    const twin = ks.find((k) => k.b.every((v, i) => Math.abs(v - c.b[i]) <= 0.15))
    if (twin) out.absorbed.set(c.id, twin.sid)
    else kept.set(c.key, [...ks, c])
  }
}

// Pola B (GKT di data live): satu tangga U digambar sebagai 3–5 tangga terpisah dengan rentang lantai yang sama,
// misalnya dua lajur (tangga biasa) + bordes di ujung yang digambar sebagai landai (ramp), atau bordes sudut + lajur tengah.
// Tiap potongan lalu naik satu lantai penuh sendiri: landai 2 × 7,7 m setinggi 3,5 m (45%) dan U mini di setiap lajur.
// Syarat dirakit: ≥ 2 lajur (bukan ramp) dan ≥ 1 bordes (ramp) di gedung & lantai yang sama, saling menempel, sejajar,
// mengisi ≥ 70% kotak pembungkusnya, bordes di satu ujung, dua pita lajur dengan celah di tengah, dan hasilnya lebih nyaman.
function assembleCores(groups: Map<string, StairPieceIn[]>, levelsOf: (g: StairPieceIn[]) => number[], rise: (b: string, a: number, c: number) => number, out: StairAssembly) {
  type G = { sid: string; base: StairPieceIn; ring: Pt[]; copies: StairPieceIn[] }
  const buckets = new Map<string, G[]>()
  for (const [sid, g] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    const lv = levelsOf(g)
    if (lv.length < 2 || out.fp.has(sid)) continue
    const base = [...g].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))[0], ring = openRing(base.ring)
    if (ring.length < 3) continue
    const k = `${base.building}|${lv.join(',')}`
    buckets.set(k, [...(buckets.get(k) ?? []), { sid, base, ring, copies: g }])
  }
  for (const list of buckets.values()) {
    if (list.length < 3) continue
    // bingkai: sisi terpanjang potongan terbesar
    const ref = [...list].sort((a, b) => areaOf(b.ring) - areaOf(a.ring))[0].ring
    const o = ref[0], m = mPerDeg(o[1])
    const M = (p: Pt): [number, number] => [(p[0] - o[0]) * m.x, (p[1] - o[1]) * m.y]
    let th = 0, best = -1
    ref.forEach((p, i) => { const a = M(p), c = M(ref[(i + 1) % ref.length]), l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > best) { best = l; th = Math.atan2(c[1] - a[1], c[0] - a[0]) } })
    const eu: [number, number] = [Math.cos(th), Math.sin(th)], ev: [number, number] = [-Math.sin(th), Math.cos(th)]
    const uv = (p: Pt): [number, number] => { const q = M(p); return [q[0] * eu[0] + q[1] * eu[1], q[0] * ev[0] + q[1] * ev[1]] }
    type B = G & { u0: number; u1: number; v0: number; v1: number; ramp: boolean }
    const boxes: B[] = []
    for (const g of list) {
      const q = g.ring.map(uv), b = { u0: Math.min(...q.map((x) => x[0])), u1: Math.max(...q.map((x) => x[0])), v0: Math.min(...q.map((x) => x[1])), v1: Math.max(...q.map((x) => x[1])) }
      const bArea = (b.u1 - b.u0) * (b.v1 - b.v0)
      if (b.u1 - b.u0 <= 1e-6 || b.v1 - b.v0 <= 1e-6 || !(bArea > 1e-6) || areaM2(q) < 0.9 * bArea) continue // tidak sejajar bingkai atau luas nol
      boxes.push({ ...g, ...b, ramp: !!g.base.ramp })
    }
    // komponen yang saling menempel
    const comp = boxes.map((_, i) => i)
    const find = (i: number): number => (comp[i] === i ? i : (comp[i] = find(comp[i])))
    const touch = (a: B, b: B) => a.u0 <= b.u1 + GAP && b.u0 <= a.u1 + GAP && a.v0 <= b.v1 + GAP && b.v0 <= a.v1 + GAP
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (touch(boxes[i], boxes[j])) comp[find(i)] = find(j)
    const parts = new Map<number, B[]>()
    boxes.forEach((b, i) => parts.set(find(i), [...(parts.get(find(i)) ?? []), b]))
    for (const ps of parts.values()) {
      const lands = ps.filter((b) => b.ramp), flights = ps.filter((b) => !b.ramp)
      if (lands.length < 1 || flights.length < 2 || ps.length > 6) continue
      const U = { u0: Math.min(...ps.map((b) => b.u0)), u1: Math.max(...ps.map((b) => b.u1)), v0: Math.min(...ps.map((b) => b.v0)), v1: Math.max(...ps.map((b) => b.v1)) }
      const du = U.u1 - U.u0, dv = U.v1 - U.v0
      if (!(du > 1e-6 && dv > 1e-6)) continue
      if (ps.reduce((s, b) => s + (b.u1 - b.u0) * (b.v1 - b.v0), 0) < 0.7 * du * dv) continue
      // bordes di ujung mana: titik berat bordes paling jauh dari tengah, dinormalkan ke setengah ukuran
      const la = lands.reduce((s, b) => s + (b.u1 - b.u0) * (b.v1 - b.v0), 0)
      if (!(la > 1e-9)) continue
      const cu = lands.reduce((s, b) => s + ((b.u0 + b.u1) / 2) * (b.u1 - b.u0) * (b.v1 - b.v0), 0) / la
      const cv = lands.reduce((s, b) => s + ((b.v0 + b.v1) / 2) * (b.u1 - b.u0) * (b.v1 - b.v0), 0) / la
      const ou = (cu - (U.u0 + U.u1) / 2) / (du / 2), ov = (cv - (U.v0 + U.v1) / 2) / (dv / 2)
      if (!Number.isFinite(ou) || !Number.isFinite(ov) || Math.max(Math.abs(ou), Math.abs(ov)) < 0.3) continue // bordes di tengah: bukan pola U ini
      const alongU = Math.abs(ou) >= Math.abs(ov)
      // koordinat t (sepanjang lari, bordes di ujung atas) dan s (melintang)
      const T = (b: { u0: number; u1: number; v0: number; v1: number }) => (alongU ? [b.u0, b.u1] : [b.v0, b.v1])
      const S = (b: { u0: number; u1: number; v0: number; v1: number }) => (alongU ? [b.v0, b.v1] : [b.u0, b.u1])
      const [T0, T1] = T(U), [S0, S1] = S(U), landAtHi = (alongU ? ou : ov) > 0
      const landStart = landAtHi ? Math.min(...lands.map((b) => T(b)[0])) : Math.max(...lands.map((b) => T(b)[1]))
      // lajur = potongan biasa di luar pita bordes; harus ada dua pita melintang dengan celah di tengah
      const lanes = flights.filter((b) => (landAtHi ? T(b)[1] <= landStart + GAP : T(b)[0] >= landStart - GAP)).map(S).sort((a, b) => a[0] - b[0])
      if (lanes.length < 2) continue
      const lo = lanes[0], hi = lanes[lanes.length - 1]
      const well = hi[0] - lo[1]
      if (!(well >= -GAP) || lo[1] - S0 < 0.6 || S1 - hi[0] < 0.6) continue
      const lv = levelsOf(list[0].copies), h = rise(list[0].base.building, lv[0], lv[1])
      if (!(h > 0)) continue
      const before = Math.max(...ps.map((b) => RANK[stairLayout(b.u1 - b.u0, b.v1 - b.v0, h, prefOf(b.base.shape), b.ramp).fit]))
      const L = T1 - T0, W = S1 - S0, after = stairLayout(L, W, h, 'u', false, Math.max(well, 0))
      if (RANK[after.fit] >= before || after.fit === 'tight') continue
      const [ta, tb] = landAtHi ? [T0, T1] : [T1, T0]
      const P = (t: number, sv: number): Pt => { const [u, v] = alongU ? [t, sv] : [sv, t]; return [o[0] + (u * eu[0] + v * ev[0]) / m.x, o[1] + (u * eu[1] + v * ev[1]) / m.y] }
      // lajur pertama (naik dari lantai bawah ke bordes) menurut arah mata angin, sama di semua lantai:
      // lari timur–barat → mulai di lajur selatan, selesai di lajur utara; lari utara–selatan → mulai di lajur barat.
      const run = alongU ? eu : ev
      const ew = Math.abs(run[0]) >= Math.abs(run[1])
      const tm = (T0 + T1) / 2, key = (sv: number) => { const q = M(P(tm, sv)); return ew ? q[1] : q[0] }
      const loFirst = key((lo[0] + lo[1]) / 2) <= key((hi[0] + hi[1]) / 2)
      const first = loFirst ? lo : hi, [va, vb] = loFirst ? [S0, S1] : [S1, S0]
      const lead = flights.find((b) => S(b)[0] === first[0] && S(b)[1] === first[1])!
      out.fp.set(lead.sid, { ring: [P(ta, va), P(tb, va), P(tb, vb), P(ta, vb)], ...(L < W ? { axis: true as const } : {}), shape: 'u', well: Math.max(well, 0) })
      for (const b of ps) if (b !== lead) for (const c of b.copies) out.absorbed.set(c.id, lead.sid)
    }
  }
}
// Pola C (MST di data live): tiap lajur digambar sebagai tangga satu lantai sendiri, berdampingan:
// "Lantai 1 – Lantai 2" [a, b] dan di sebelahnya "Lantai 2 – Lantai 3" [b, c], sejajar, panjang hampir sama, celah ≤ 30 cm.
// Sendiri-sendiri rumus memilih U mini di tiap lajur (lajur 0,9–1,5 m) atau tangga yang terlalu curam.
// - Lajur cukup panjang untuk satu lantai lurus berbordes: tiap tangga tetap di lajurnya, bentuk bordes tengah, arah bergantian
//   (tangga atas mulai di ujung tempat tangga bawah tiba).
// - Tidak cukup: dua lajur = satu tangga U per lantai (lajur pertama = lajur tangga bawah, bordes di ujung atas lajur itu);
//   salinan tangga bawah di lantai b diserap, salinan tangga atas di lantai b mendapat lantai bawah a (lubang pelat, panah TURUN).
// Tangga dengan bentuk dipilih manual (lurus/bordes/U), landai, atau yang sudah dirakit tidak disentuh.
function assemblePairs(groups: Map<string, StairPieceIn[]>, levelsOf: (g: StairPieceIn[]) => number[], rise: (b: string, a: number, c: number) => number, out: StairAssembly) {
  type G = { sid: string; base: StairPieceIn; ring: Pt[]; lv: number[]; copies: StairPieceIn[] }
  const cand: G[] = []
  for (const [sid, g] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    const lv = levelsOf(g)
    if (lv.length !== 2 || out.fp.has(sid) || g.some((c) => out.absorbed.has(c.id))) continue
    const base = [...g].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))[0], ring = openRing(base.ring)
    if (ring.length < 3 || base.ramp || prefOf(base.shape) !== 'auto') continue
    if ([...out.absorbed.values()].includes(sid)) continue
    cand.push({ sid, base, ring, lv, copies: g })
  }
  const used = new Set<string>()
  for (const A of cand) {
    if (used.has(A.sid)) continue
    const [[l0, l1], [r0]] = railsOf(A.ring, A.base.axis, A.base.rev)
    const m = mPerDeg(l0[1])
    const M = (p: Pt): [number, number] => [(p[0] - l0[0]) * m.x, (p[1] - l0[1]) * m.y]
    const a = M(l1), b = M(r0), len = Math.hypot(a[0], a[1]), wid = Math.hypot(b[0], b[1])
    if (!(len > 0.6 && wid > 0.6)) continue
    const eu: Pt = [a[0] / len, a[1] / len], ev: Pt = [b[0] / wid, b[1] / wid]
    const uv = (p: Pt): Pt => { const q = M(p); return [q[0] * eu[0] + q[1] * eu[1], q[0] * ev[0] + q[1] * ev[1]] }
    if (areaM2(A.ring.map(uv)) < 0.9 * len * wid) continue
    for (const B of cand) {
      if (B === A || used.has(B.sid) || B.base.building !== A.base.building || B.lv[0] !== A.lv[1]) continue
      const q = B.ring.map(uv), bb = { u0: Math.min(...q.map((x) => x[0])), u1: Math.max(...q.map((x) => x[0])), v0: Math.min(...q.map((x) => x[1])), v1: Math.max(...q.map((x) => x[1])) }
      const bl = bb.u1 - bb.u0, bw = bb.v1 - bb.v0
      if (!(bl > 1e-6 && bw >= 0.6) || areaM2(q) < 0.9 * bl * bw) continue // tidak sejajar atau luas nol
      const ov = Math.min(len, bb.u1) - Math.max(0, bb.u0)
      if (ov < 0.8 * Math.max(len, bl)) continue // panjang & letak lajur harus hampir sama
      const side = bb.v0 >= wid - 0.05 ? 1 : bb.v1 <= 0.05 ? -1 : 0 // B di sisi mana (melintang) dari A
      const gap = side > 0 ? bb.v0 - wid : -bb.v1
      if (!side || gap > GAP) continue
      const h1 = rise(A.base.building, A.lv[0], A.lv[1]), h2 = rise(A.base.building, B.lv[0], B.lv[1])
      if (!(h1 > 0 && h2 > 0)) continue
      const P = (u: number, v: number): Pt => [l0[0] + (u * eu[0] + v * ev[0]) / m.x, l0[1] + (u * eu[1] + v * ev[1]) / m.y]
      const fitOf = (L: number, W: number, s: StairPref) => Math.max(RANK[stairLayout(L, W, h1, s).fit], RANK[stairLayout(L, W, h2, s).fit])
      const box = (L: number, W: number, fn: (L: number, W: number) => Pt[]): StairFootprint => ({ ring: fn(L, W), ...(L < W ? { axis: true as const } : {}) })
      if (fitOf(len, wid, 'landing') === 0 && fitOf(bl, bw, 'landing') === 0) {
        // lurus berbordes per lajur: A naik searah gambarnya, B mulai di ujung tempat A tiba
        out.fp.set(A.sid, { ...box(len, wid, () => [P(0, 0), P(len, 0), P(len, wid), P(0, wid)]), shape: 'landing' })
        out.fp.set(B.sid, { ...box(bl, bw, () => [P(bb.u1, bb.v0), P(bb.u0, bb.v0), P(bb.u0, bb.v1), P(bb.u1, bb.v1)]), shape: 'landing' })
      } else {
        const t0 = Math.min(0, bb.u0), t1 = Math.max(len, bb.u1), L = t1 - t0
        const [va, vb] = side > 0 ? [0, bb.v1] : [wid, bb.v0], W = Math.abs(vb - va)
        if (fitOf(L, W, 'u') === 2) continue
        const fp: StairFootprint = { ...box(L, W, () => [P(t0, va), P(t1, va), P(t1, vb), P(t0, vb)]), shape: 'u', well: Math.max(gap, 0) }
        out.fp.set(A.sid, fp); out.fp.set(B.sid, fp)
        for (const c of A.copies) if (c.level === A.lv[1]) out.absorbed.set(c.id, B.sid)
        for (const c of B.copies) if (c.level === B.lv[0]) out.below.set(c.id, A.lv[0])
      }
      used.add(A.sid); used.add(B.sid)
      // lajur yang digambar dua kali (rentang & jejak sama dengan A atau B): ikut diserap supaya tidak ada U mini di atasnya
      const bx = (r: Pt[]) => { const z = r.map(uv); return [Math.min(...z.map((x) => x[0])), Math.max(...z.map((x) => x[0])), Math.min(...z.map((x) => x[1])), Math.max(...z.map((x) => x[1]))] }
      const twins: [G, number[]][] = [[A, [0, len, 0, wid]], [B, [bb.u0, bb.u1, bb.v0, bb.v1]]]
      for (const X of cand) {
        if (used.has(X.sid) || X.base.building !== A.base.building) continue
        const xb = bx(X.ring), hit = twins.find(([T, tb]) => T.lv.join() === X.lv.join() && tb.every((v, i) => Math.abs(v - xb[i]) <= 0.15))
        if (!hit) continue
        for (const c of X.copies) out.absorbed.set(c.id, hit[0].sid)
        used.add(X.sid)
      }
      break
    }
  }
}
const areaOf = (ring: Pt[]) => { const m = mPerDeg(ring[0][1]); return areaM2(ring.map((p) => [(p[0] - ring[0][0]) * m.x, (p[1] - ring[0][1]) * m.y])) }
