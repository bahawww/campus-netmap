// Menghasilkan tabel pemetaan token bersama (markdown) dari modul StyleX asli lewat mesin codemod yang sama.
// Dipakai untuk menempel ke docs/migration/PORTING.md; tests/migrate/porting.test.ts memastikan dokumen memuat setiap baris.
//   node scripts/migrate/porting-table.ts
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildEnv, evalVal } from './stylex-to-tw.ts'
import { colorSuffix, SHARED_OVERRIDE, themeColors } from './map.ts'

const ROOT = resolve(import.meta.dirname, '../..')
const load = (rel: string) => buildEnv(join(ROOT, rel), readFileSync(join(ROOT, rel), 'utf8'), ROOT)

export interface Row { name: string; value: string; tw: string; note?: string }

const theme = themeColors(ROOT)
const RADIUS: Record<string, string> = { chip: 'rounded-chip', inset: 'rounded-inset', ctl: 'rounded-ctl', tile: 'rounded-tile', card: 'rounded-card', frame: 'rounded-frame', pill: 'rounded-pill' }

export function constRows(): Row[] {
  const rows: Row[] = []
  const app = load('src/styles/app.stylex.ts')
  const val = (env: ReturnType<typeof load>, ns: string, k: string) => String(evalVal(env.constObjs.get(ns)!.get(k), env))
  for (const k of app.constObjs.get('mq')!.keys()) rows.push({ name: `mq.${k}`, value: val(app, 'mq', k), tw: `${k}:` })
  const bpMap: Record<string, string> = { sm: 'sm:', md: 'md:', lg: 'lg:', xl: 'xl:', maxSm: 'max-sm:', maxMd: 'max-md:', maxLg: 'max-lg:', coarse: 'coarse:', short: 'short:', print: 'print:', reduce: 'motion-reduce:', hover: 'hover:' }
  for (const k of app.constObjs.get('bp')!.keys()) rows.push({ name: `bp.${k}`, value: val(app, 'bp', k), tw: bpMap[k] })
  for (const k of app.constObjs.get('c')!.keys()) { const v = val(app, 'c', k); rows.push({ name: `c.${k}`, value: v, tw: `${colorSuffix(v, theme)}`, note: 'awalan warna' }) }
  for (const k of app.constObjs.get('net')!.keys()) { const v = val(app, 'net', k); rows.push({ name: `net.${k}`, value: v, tw: k === 'none' ? 'disabled' : `${colorSuffix(v, theme)}`, note: k === 'none' ? '' : `sama nilainya dengan status-${k === 'up' ? 'normal' : k === 'warn' ? 'warning' : 'down'}` }) }
  for (const k of app.constObjs.get('motion')!.keys()) rows.push({ name: `motion.${k}`, value: val(app, 'motion', k), tw: k === 'ease' ? 'ease-out' : `duration-${k}` })
  for (const k of app.constObjs.get('r')!.keys()) {
    const v = val(app, 'r', k)
    const tw = RADIUS[k] ?? (k === 'float' ? 'shadow-float' : k === 'modal' ? 'shadow-modal' : k === 'ctlH' ? 'h-ctl / min-h-ctl' : 'h-ctl-sm / min-h-ctl-sm')
    rows.push({ name: `r.${k}`, value: v, tw })
  }
  const shell = load('src/shell/shell.stylex.ts')
  const matMap: Record<string, string> = { hairline: 'hairline', barBg: 'bar', page: 'bg', card: 'surface', shadowSm: 'shadow-1', shadowFloat: 'shadow-3', fieldFill: 'fill-tertiary', ease: 'ease-standard', dur: 'duration-standard' }
  for (const k of shell.constObjs.get('mat')!.keys()) rows.push({ name: `mat.${k}`, value: val(shell, 'mat', k), tw: matMap[k], note: k === 'shadowFloat' ? 'BUKAN shadow-float, itu shadow-2' : k === 'dur' ? 'BELUM ada di tema (220ms): tambahan tema' : k === 'hairline' ? 'juga border-hairline, rule-*' : '' })
  return rows
}

/** Entri stylex.create bersama (t, fw, u, kit, k, handle): kelas hasil pemetaan, atau alasan tetap StyleX. */
export function createRows(): Row[] {
  const rows: Row[] = []
  const files: [string, string[]][] = [['src/styles/ui.ts', ['t', 'fw', 'u']], ['src/styles/kit.ts', ['kit', 'handle']], ['src/components/editor/kit/base.ts', ['k']]]
  // kit/base.ts (k.*) dicabut slice S7 setelah editor pindah ke Tailwind; modul yang sudah tidak ada dilewati
  for (const [rel, names] of files.filter(([rel]) => existsSync(join(ROOT, rel)))) {
    const env = load(rel)
    for (const n of names) for (const [key, e] of env.creates.get(n)!.entries) {
      const ov = SHARED_OVERRIDE[n]?.[key]
      const tw = ov ? ov.cls : 'items' in e.res ? e.res.items.map((i) => i.cls).filter(Boolean).join(' ') || '(tanpa kelas)' : `TETAP StyleX: ${e.res.left}`
      rows.push({ name: `${n}.${key}`, value: '', tw })
    }
  }
  return rows
}

export function markdown(rows: Row[]): string {
  return rows.map((r) => {
    const tw = r.tw.startsWith('TETAP') ? r.tw : `\`${r.tw}\``
    return `| \`${r.name}\` | ${r.value ? `\`${r.value}\`` : ''} | ${tw}${r.note ? ` (${r.note})` : ''} |`
  }).join('\n')
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const h = '| Token | Nilai | Tailwind |\n|---|---|---|\n'
  console.log(`<!-- consts -->\n${h}${markdown(constRows())}\n<!-- create -->\n${h}${markdown(createRows())}`)
}
