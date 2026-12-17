// Codemod StyleX -> Tailwind (Fase 3). Resep: docs/migration/PORTING.md. Tabel: scripts/migrate/map.ts.
//   node scripts/migrate/stylex-to-tw.ts --dry [berkas|folder ...]     laporan per berkas, tanpa menulis
//   node scripts/migrate/stylex-to-tw.ts --write [berkas|folder ...]   tulis hasil (default src/)
// Opsi: --components (ubah juga spread pada komponen, anggap menerima className), --json, --verbose (alasan per berkas).
// Prinsip: hanya yang ekuivalen persis diubah. Sisanya tetap StyleX dengan penanda `// TODO(tw): <alasan>` di entri stylex.create.
// Pemotongan teks (bukan generator): format berkas lain tidak berubah.
import { createRequire } from 'node:module'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { astryxToken, atomsOf, chainPrefix, mapGroup, SHARED_OVERRIDE, themeColors, variantOf, type Left, type Scalar } from './map.ts'

const req = createRequire(import.meta.url)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any
const parser = req('@babel/parser') as { parse(code: string, o: object): N }
const traverseMod = req('@babel/traverse')
const traverse = (traverseMod.default ?? traverseMod) as (ast: N, v: object) => void

// Dipecah supaya plugin StyleX vitest (yang mencari teks ini) tidak memproses codemod sendiri
const STYLEX_PKG = '@stylexjs/' + 'stylex'
const UNRES = Symbol('unresolved')
type Val = Scalar | null | typeof UNRES

export interface EntryItem { cls: string; props: string[]; chain: string }
export type EntryRes = { items: EntryItem[] } | { left: string }
export interface Report {
  file: string
  calls: { total: number; converted: number; left: Record<string, number> }
  entries: { total: number; converted: number; left: Record<string, number> }
  keyframes: { name: string; text: string }[]
  xstyle: number
  /** Token kelas yang dipancarkan (untuk verifikasi terhadap compiler Tailwind) */
  classes: string[]
  changed: boolean
}
export interface Opts { root: string; components?: boolean }

const parse = (code: string): N => parser.parse(code, { sourceType: 'module', plugins: ['typescript', 'jsx'], errorRecovery: false })
const text = (code: string, n: N) => code.slice(n.start, n.end)

// ---------- Lingkungan per berkas ----------

interface CreateInfo { id: N; decl: N; stmt: N; exported: boolean; entries: Map<string, { prop: N; res: EntryRes }> }
export interface Env {
  file: string; code: string; ast: N; root: string; theme: Set<string>
  imports: Map<string, { source: string; imported: string }>
  consts: Map<string, N> // const X = <ekspresi> tingkat atas
  constObjs: Map<string, Map<string, N>> // defineConsts / defineVars
  creates: Map<string, CreateInfo>
  seen: Set<string>
}
const envCache = new Map<string, Env>()

function resolveSource(from: string, source: string): string | null {
  if (!source.startsWith('.')) return null
  const base = resolve(dirname(from), source)
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) if (existsSync(c) && statSync(c).isFile()) return c
  return null
}

function isStylexCall(n: N, name: string): boolean {
  return n?.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.type === 'Identifier' && n.callee.object.name === 'stylex' && n.callee.property.name === name
}

export function buildEnv(file: string, code: string, root: string): Env {
  const ast = parse(code)
  const env: Env = { file, code, ast, root, theme: themeColors(root), imports: new Map(), consts: new Map(), constObjs: new Map(), creates: new Map(), seen: new Set() }
  for (const st of ast.program.body) {
    if (st.type === 'ImportDeclaration') {
      for (const s of st.specifiers) {
        env.imports.set(s.local.name, { source: st.source.value, imported: s.type === 'ImportSpecifier' ? (s.imported.name ?? s.imported.value) : s.type === 'ImportDefaultSpecifier' ? 'default' : '*' })
      }
      continue
    }
    const exported = st.type === 'ExportNamedDeclaration'
    const decl = exported ? st.declaration : st
    if (decl?.type !== 'VariableDeclaration') continue
    for (const d of decl.declarations) {
      if (d.id.type !== 'Identifier' || !d.init) continue
      const name = d.id.name
      if (isStylexCall(d.init, 'create') && d.init.arguments[0]?.type === 'ObjectExpression') {
        env.creates.set(name, { id: d.id, decl: d, stmt: st, exported, entries: new Map() })
      } else if ((isStylexCall(d.init, 'defineConsts') || isStylexCall(d.init, 'defineVars')) && d.init.arguments[0]?.type === 'ObjectExpression') {
        const m = new Map<string, N>()
        for (const p of d.init.arguments[0].properties) if (p.type === 'ObjectProperty') m.set(p.key.name ?? p.key.value, p.value)
        env.constObjs.set(name, m)
      } else if (decl.kind === 'const') env.consts.set(name, d.init)
    }
  }
  for (const [, info] of env.creates) {
    for (const p of info.decl.init.arguments[0].properties) {
      if (p.type !== 'ObjectProperty') continue
      const key = p.key.type === 'Identifier' ? p.key.name : p.key.value
      info.entries.set(key, { prop: p, res: analyzeEntry(p.value, env) })
    }
  }
  return env
}

export function sharedEnv(from: Env, source: string): Env | null {
  const p = resolveSource(from.file, source)
  if (!p) return null
  let e = envCache.get(p)
  if (!e) { e = buildEnv(p, readFileSync(p, 'utf8'), from.root); envCache.set(p, e) }
  return e
}

// ---------- Evaluasi nilai ----------

export function evalVal(n: N, env: Env): Val {
  switch (n?.type) {
    case 'StringLiteral': return n.value
    case 'NumericLiteral': return n.value
    case 'NullLiteral': return null
    case 'Identifier': {
      if (n.name === 'undefined') return null
      const c = env.consts.get(n.name)
      if (!c || env.seen.has(n.name)) return UNRES
      env.seen.add(n.name)
      try { return evalVal(c, env) } finally { env.seen.delete(n.name) }
    }
    case 'TemplateLiteral': {
      let s = n.quasis[0].value.cooked
      for (let i = 0; i < n.expressions.length; i++) {
        const v = evalVal(n.expressions[i], env)
        if (v === UNRES || v === null) return UNRES
        s += String(v) + n.quasis[i + 1].value.cooked
      }
      return s
    }
    case 'UnaryExpression': {
      const v = evalVal(n.argument, env)
      return n.operator === '-' && typeof v === 'number' ? -v : UNRES
    }
    case 'BinaryExpression': {
      const a = evalVal(n.left, env); const b = evalVal(n.right, env)
      return n.operator === '+' && typeof a === 'string' && typeof b === 'string' ? a + b : UNRES
    }
    case 'TSAsExpression': case 'TSSatisfiesExpression': return evalVal(n.expression, env)
    case 'MemberExpression': {
      if (n.object.type !== 'Identifier') return UNRES
      const key = n.computed ? (n.property.type === 'StringLiteral' ? n.property.value : null) : n.property.name
      if (key === null) return UNRES
      const imp = env.imports.get(n.object.name)
      if (imp?.source.includes('@astryxdesign') && imp.source.endsWith('tokens.stylex')) return astryxToken(imp.imported, key) ?? UNRES
      let objs = env.constObjs.get(n.object.name)
      let owner = env
      if (!objs && imp) {
        const se = sharedEnv(env, imp.source)
        objs = se?.constObjs.get(imp.imported)
        if (se) owner = se
      }
      const node = objs?.get(key)
      return node ? evalVal(node, owner) : UNRES
    }
    default: return UNRES
  }
}

const keyOf = (p: N, env: Env): string | typeof UNRES => {
  if (p.computed) { const v = evalVal(p.key, env); return typeof v === 'string' ? v : UNRES }
  return p.key.type === 'Identifier' ? p.key.name : String(p.key.value)
}

// ---------- Analisis satu entri stylex.create ----------

export function analyzeEntry(node: N, env: Env): EntryRes {
  if (node.type !== 'ObjectExpression') return { left: node.type.includes('Function') ? 'dynamic-fn' : `entry:${node.type}` }
  const groups = new Map<string, { chain: string[]; decls: Map<string, Scalar> }>()
  const slot = (chain: string[]) => {
    const k = chain.join('|')
    let g = groups.get(k)
    if (!g) groups.set(k, (g = { chain, decls: new Map() }))
    return g
  }
  const fail = (r: string) => ({ left: r })
  const walkDecl = (prop: string, v: N, chain: string[]): string | null => {
    if (v.type === 'ObjectExpression') {
      for (const q of v.properties) {
        if (q.type !== 'ObjectProperty') return 'spread'
        const k = keyOf(q, env)
        if (k === UNRES) return `condition:dinamis:${prop}`
        if (k === 'default') { const r = walkDecl(prop, q.value, chain); if (r) return r; continue }
        const vv = variantOf(k)
        if ('left' in vv) return vv.left
        const r = walkDecl(prop, q.value, [...chain, ...vv])
        if (r) return r
      }
      return null
    }
    if (v.type === 'ArrayExpression') return `array-value:${prop}`
    const s = evalVal(v, env)
    if (s === UNRES) return `dynamic-value:${prop}`
    if (s !== null) slot(chain).decls.set(prop, s)
    return null
  }
  const walkBlock = (obj: N, chain: string[]): string | null => {
    for (const p of obj.properties) {
      if (p.type !== 'ObjectProperty') return 'spread'
      const k = keyOf(p, env)
      if (k === UNRES) return 'key-dinamis'
      if (k.startsWith(':') || k.startsWith('@')) {
        if (p.value.type !== 'ObjectExpression') return `condition:${k}`
        const vv = variantOf(k)
        if ('left' in vv) return vv.left
        const r = walkBlock(p.value, [...chain, ...vv])
        if (r) return r
      } else {
        const r = walkDecl(k, p.value, chain)
        if (r) return r
      }
    }
    return null
  }
  const r = walkBlock(node, [])
  if (r) return fail(r)
  const items: EntryItem[] = []
  for (const { chain, decls } of groups.values()) {
    const prefix = chainPrefix(chain)
    if (typeof prefix !== 'string') return fail(prefix.left)
    const m = mapGroup(decls, { theme: env.theme })
    if ('left' in m) return fail((m as Left).left)
    for (const it of m) items.push({ cls: it.cls.split(' ').filter(Boolean).map((c) => `${prefix}${c}`).join(' '), props: it.props, chain: chain.join('|') })
  }
  return { items }
}

// ---------- Argumen stylex.props ----------

interface Guard { src: string; tid?: number; br?: number; test?: string }
interface Part { guards: Guard[]; ref: Ref; items: (EntryItem & { guards: Guard[]; dropped: boolean })[] }
interface Ref { kind: 'local' | 'shared'; name: string; key: string; res: EntryRes; member: N }

const needsParens = (n: N) => (n.type === 'LogicalExpression' && n.operator !== '&&') || ['ConditionalExpression', 'AssignmentExpression', 'SequenceExpression', 'ArrowFunctionExpression', 'AwaitExpression', 'TSAsExpression'].includes(n.type)
const guardSrc = (code: string, n: N) => (needsParens(n) ? `(${text(code, n)})` : text(code, n))
const negate = (s: string) => (/^[\w.$]+$/.test(s) ? `!${s}` : `!(${s})`)
const exclusive = (a: Guard[], b: Guard[]) => a.some((g) => g.tid !== undefined && b.some((h) => h.tid === g.tid && h.br !== g.br))

// ---------- Transformasi ----------

export function transform(code: string, file: string, opts: Opts): { code: string; report: Report } {
  const env = buildEnv(file, code, opts.root)
  const report: Report = { file: relative(opts.root, file), calls: { total: 0, converted: 0, left: {} }, entries: { total: 0, converted: 0, left: {} }, keyframes: [], xstyle: 0, classes: [], changed: false }
  const bump = (m: Record<string, number>, r: string) => { const k = r.split(':').slice(0, 2).join(':'); m[k] = (m[k] ?? 0) + 1 }

  interface Call { path: N; node: N; spread: N; wrap: N | null; open: N; parts: Part[]; reason: string | null; replacement?: string }
  const calls: Call[] = []
  const argMembers = new Set<N>()
  const blocked = new Map<string, string>() // "nama.kunci" -> alasan
  const keyOfRef = (name: string, key: string) => `${name}.${key}`

  const hasStylexNs = [...env.imports.entries()].some(([, v]) => v.source === STYLEX_PKG)
  if (!hasStylexNs) return { code, report }

  const resolveRef = (member: N, scope: N): Ref | string => {
    if (member.object.type !== 'Identifier') return 'arg:member'
    const key = member.computed ? (member.property.type === 'StringLiteral' ? member.property.value : null) : member.property.name
    if (key === null) return 'arg:computed'
    const name = member.object.name
    const b = scope.getBinding(name)
    if (!b) return 'arg:unbound'
    const local = env.creates.get(name)
    if (local && b.path.node === local.decl) {
      const e = local.entries.get(key)
      return e ? { kind: 'local', name, key, res: e.res, member } : `arg:no-entry:${key}`
    }
    const imp = env.imports.get(name)
    if (imp && b.path.isImportSpecifier()) {
      const se = sharedEnv(env, imp.source)
      const ov = imp.source.endsWith('styles/ui') ? SHARED_OVERRIDE[imp.imported]?.[key] : undefined
      if (ov) return { kind: 'shared', name, key, res: { items: [{ cls: ov.cls, props: ov.props, chain: '' }] }, member }
      const e = se?.creates.get(imp.imported)?.entries.get(key)
      return e ? { kind: 'shared', name, key, res: e.res, member } : `arg:shared-unknown:${name}.${key}`
    }
    return 'arg:not-stylex'
  }

  traverse(env.ast, {
    CallExpression(path: N) {
      const n = path.node
      if (!isStylexCall(n, 'props')) return
      const call: Call = { path, node: n, spread: null, wrap: null, open: null, parts: [], reason: null }
      calls.push(call)
      let tid = 0
      const parseArg = (a: N, guards: Guard[]): string | null => {
        if (a.type === 'NullLiteral' || (a.type === 'Identifier' && a.name === 'undefined') || (a.type === 'BooleanLiteral' && !a.value)) return null
        if (a.type === 'MemberExpression') {
          const r = resolveRef(a, path.scope)
          if (typeof r === 'string') {
            if (!a.computed || a.property.type === 'StringLiteral') argMembers.add(a)
            return r
          }
          argMembers.add(a)
          call.parts.push({ guards, ref: r, items: [] })
          return null
        }
        if (a.type === 'LogicalExpression' && a.operator === '&&') {
          const g = guardSrc(code, a.left)
          return parseArg(a.right, [...guards, { src: g }])
        }
        if (a.type === 'ConditionalExpression') {
          const t = guardSrc(code, a.test); const id = ++tid
          return parseArg(a.consequent, [...guards, { src: t, tid: id, br: 0, test: t }]) ?? parseArg(a.alternate, [...guards, { src: negate(t), tid: id, br: 1, test: t }])
        }
        return `arg:${a.type}`
      }
      for (const a of n.arguments) {
        if (a.type === 'MemberExpression' || a.type === 'LogicalExpression' || a.type === 'ConditionalExpression' || a.type === 'NullLiteral' || a.type === 'Identifier' || a.type === 'BooleanLiteral') {
          const r = parseArg(a, [])
          if (r) { call.reason ??= r }
        } else call.reason ??= `arg:${a.type}`
      }
      // posisi: harus {...stylex.props()} atau {...withClass(x, stylex.props())} pada elemen JSX
      const p = path.parentPath
      if (p.isJSXSpreadAttribute()) call.spread = p.node
      else if (p.isCallExpression() && p.node.callee.type === 'Identifier' && p.node.callee.name === 'withClass' && p.node.arguments.length === 2 && p.node.arguments[1] === n && p.parentPath.isJSXSpreadAttribute()) {
        call.wrap = p.node
        call.spread = p.parentPath.node
      } else call.reason ??= 'not-jsx-spread'
      if (call.spread) {
        const open = (call.wrap ? path.parentPath.parentPath : p).parentPath.node
        call.open = open
        const tag = open.name
        if (!(tag.type === 'JSXIdentifier' && /^[a-z]/.test(tag.name)) && !opts.components) call.reason ??= 'spread-on-component'
        const others = open.attributes.filter((x: N) => x !== call.spread)
        if (others.some((x: N) => x.type === 'JSXAttribute' && x.name.name === 'className')) call.reason ??= 'className-conflict'
        if (others.some((x: N) => x.type === 'JSXSpreadAttribute' && text(code, x).includes('stylex.props'))) call.reason ??= 'multiple-props-spread'
      }
    },
  })

  // Entri yang dipakai di luar stylex.props (xstyle, dll.) atau tidak dipakai sama sekali
  const consumed = new Set<string>()
  for (const c of calls) for (const p of c.parts) if (p.ref.kind === 'local') consumed.add(keyOfRef(p.ref.name, p.ref.key))
  traverse(env.ast, {
    Program(path: N) {
      for (const [name, info] of env.creates) {
        const b = path.scope.getBinding(name)
        if (info.exported) for (const k of info.entries.keys()) blocked.set(keyOfRef(name, k), 'exported')
        for (const ref of b?.referencePaths ?? []) {
          const m = ref.parentPath
          if (m.isMemberExpression() && m.node.object === ref.node && argMembers.has(m.node)) continue
          const key = m.isMemberExpression() && !m.node.computed ? m.node.property.name : null
          const inX = m.parentPath?.parentPath?.isJSXAttribute?.() && m.parentPath.parentPath.node.name.name === 'xstyle'
          if (inX) report.xstyle++
          const why = inX ? 'xstyle' : 'used-outside-props'
          if (key) blocked.set(keyOfRef(name, key), why)
          else for (const k of info.entries.keys()) blocked.set(keyOfRef(name, k), why)
        }
        for (const k of info.entries.keys()) if (!consumed.has(keyOfRef(name, k)) && !blocked.has(keyOfRef(name, k))) blocked.set(keyOfRef(name, k), 'unreferenced')
      }
    },
  })

  // Entri berstatus left dan tabrakan: tentukan alasan tingkat panggilan
  for (const c of calls) {
    if (c.reason) continue
    for (const p of c.parts) if ('left' in p.ref.res) { c.reason = `entry:${p.ref.res.left}`; break }
    if (c.reason) continue
    c.parts.forEach((p) => { p.items = (p.ref.res as { items: EntryItem[] }).items.map((i) => ({ ...i, guards: p.guards.slice(), dropped: false })) })
    for (let i = 0; i < c.parts.length && !c.reason; i++) {
      for (let j = i + 1; j < c.parts.length && !c.reason; j++) {
        const pi = c.parts[i]; const pj = c.parts[j]
        if (exclusive(pi.guards, pj.guards)) continue
        for (const a of pi.items) for (const b of pj.items) {
          if (a.chain !== b.chain) continue
          const aa = new Set(a.props.flatMap(atomsOf)); const overlap = b.props.flatMap(atomsOf).some((x) => aa.has(x))
          if (!overlap) continue
          const same = [...a.props].sort().join() === [...b.props].sort().join()
          if (!same || (b.cls === '' && a.cls !== '')) { c.reason = `conflict:${a.props[0]}/${b.props[0]}`; break }
          if (pj.guards.length === 0) a.dropped = true
          else {
            const g = pj.guards[0]
            a.guards.push(pj.guards.length === 1 && g.tid !== undefined
              ? (g.br === 0 ? { src: negate(g.test!), tid: g.tid, br: 1, test: g.test } : { src: g.test!, tid: g.tid, br: 0, test: g.test })
              : { src: negate(pj.guards.map((x) => x.src).join(' && ')) })
            if (a.guards.some((x) => x.tid !== undefined && a.guards.some((y) => y.tid === x.tid && y.br !== x.br))) a.dropped = true
          }
        }
      }
    }
  }

  // Panggilan yang tetap StyleX menahan entri lokalnya di stylex.create. Panggilan lain tetap boleh pindah:
  // entri yang tertahan hanya tidak dihapus, jadi StyleX dan Tailwind hidup berdampingan sampai panggilan terakhir beres.
  for (const c of calls) {
    if (!c.reason) continue
    for (const p of c.parts) if (p.ref.kind === 'local') {
      const k = keyOfRef(p.ref.name, p.ref.key)
      if (!blocked.has(k)) blocked.set(k, `call:${c.reason}`)
    }
  }

  // ---------- Edit ----------
  const edits: { start: number; end: number; text: string }[] = []
  const usedCn = { v: false }
  for (const c of calls) {
    report.calls.total++
    if (c.reason) { bump(report.calls.left, c.reason); continue }
    const lit = (g: string) => `'${g}'`
    const groups = new Map<string, { guards: Guard[]; cls: string[] }>()
    for (const p of c.parts) for (const it of p.items) {
      if (it.dropped || !it.cls) continue
      const k = it.guards.map((g) => g.src).join(' && ')
      let g = groups.get(k)
      if (!g) groups.set(k, (g = { guards: it.guards, cls: [] }))
      g.cls.push(it.cls)
    }
    for (const g of groups.values()) report.classes.push(...g.cls.join(' ').split(' '))
    const args: string[] = []
    let rawFirst: N = null
    if (c.wrap) rawFirst = c.wrap.arguments[0]
    const done = new Set<string>()
    for (const [k, g] of groups) {
      if (done.has(k)) continue
      const cls = [...new Set(g.cls.join(' ').split(' '))].join(' ')
      if (g.guards.length === 0) { args.push(lit(cls)); continue }
      const one = g.guards.length === 1 ? g.guards[0] : null
      if (one && one.tid !== undefined && one.br === 0) {
        const other = [...groups].find(([k2, g2]) => k2 !== k && g2.guards.length === 1 && g2.guards[0].tid === one.tid && g2.guards[0].br === 1)
        if (other) { done.add(other[0]); args.push(`${one.src} ? ${lit(cls)} : ${lit([...new Set(other[1].cls.join(' ').split(' '))].join(' '))}`); continue }
      }
      args.push(`${k} && ${lit(cls)}`)
    }
    const prefixArg = rawFirst ? text(code, rawFirst) : null
    let out: string | null
    if (prefixArg === null && args.length === 0) out = null
    else if (prefixArg === null && args.length === 1 && args[0].startsWith("'")) out = `className="${args[0].slice(1, -1)}"`
    else { usedCn.v = true; out = `className={cn(${[...(prefixArg ? [prefixArg] : []), ...args].join(', ')})}` }
    let start = c.spread.start
    if (out === null && /\s/.test(code[start - 1] ?? '')) start--
    edits.push({ start, end: c.spread.end, text: out ?? '' })
    report.calls.converted++
  }

  // Entri: hapus yang sudah pindah, tandai yang tersisa
  for (const [name, info] of env.creates) {
    const removed: N[] = []
    for (const [key, e] of info.entries) {
      report.entries.total++
      const why = blocked.get(keyOfRef(name, key)) ?? ('left' in e.res ? e.res.left : null)
      if (!why) { removed.push(e.prop); report.entries.converted++; continue }
      bump(report.entries.left, 'left' in e.res ? e.res.left : why)
      const reason = 'left' in e.res ? e.res.left : why
      const lineStart = code.lastIndexOf('\n', e.prop.start - 1) + 1
      const prevLineStart = code.lastIndexOf('\n', lineStart - 2) + 1
      if (!/^\s*$/.test(code.slice(lineStart, e.prop.start))) { // entri berbagi baris: penanda sebaris
        if (!code.slice(Math.max(0, e.prop.start - 120), e.prop.start).includes('TODO(tw)')) edits.push({ start: e.prop.start, end: e.prop.start, text: `/* TODO(tw): ${reason} */ ` })
        continue
      }
      if (code.slice(prevLineStart, lineStart).includes('TODO(tw)')) continue
      edits.push({ start: lineStart, end: lineStart, text: `${code.slice(lineStart, e.prop.start)}// TODO(tw): ${reason}\n` })
    }
    const all = info.entries.size
    if (removed.length === all && all > 0) {
      const s = info.stmt
      const hasComments = (info.decl.init.arguments[0].innerComments?.length ?? 0) > 0
      if (!hasComments) {
        const start = code.lastIndexOf('\n', s.start - 1) + 1
        let end = code[s.end] === '\n' ? s.end + 1 : s.end
        if (code[end] === '\n' && (start === 0 || code[start - 2] === '\n')) end++ // satu baris kosong saja
        edits.push({ start, end, text: '' })
      }
      continue
    }
    for (const p of removed) {
      const lineStart = code.lastIndexOf('\n', p.start - 1) + 1
      let end = p.end
      if (code[end] === ',') end++
      const alone = /^\s*$/.test(code.slice(lineStart, p.start)) && /^[ \t]*(\n|$)/.test(code.slice(end))
      if (alone) edits.push({ start: lineStart, end: code.indexOf('\n', end) + 1, text: '' })
      else edits.push({ start: p.start, end: end + (code[end] === ' ' ? 1 : 0), text: '' })
    }
  }
  // keyframes: hanya dilaporkan dan ditandai
  traverse(env.ast, {
    VariableDeclarator(path: N) {
      const n = path.node
      if (!isStylexCall(n.init, 'keyframes') || n.id.type !== 'Identifier') return
      report.keyframes.push({ name: n.id.name, text: text(code, n.init.arguments[0]).replace(/\s+/g, ' ') })
      const st = path.parentPath.node
      const lineStart = code.lastIndexOf('\n', st.start - 1) + 1
      const prev = code.slice(code.lastIndexOf('\n', lineStart - 2) + 1, lineStart)
      if (!prev.includes('TODO(tw)')) edits.push({ start: lineStart, end: lineStart, text: '// TODO(tw): keyframes -> @keyframes + --animate-* di app/globals.css\n' })
    },
  })

  let out = code
  for (const e of edits.sort((a, b) => b.start - a.start || b.end - a.end)) out = out.slice(0, e.start) + e.text + out.slice(e.end)
  report.changed = out !== code
  if (report.changed) out = fixImports(out, code, file, opts.root, usedCn.v)
  return { code: out, report }
}

// ---------- Impor ----------

const SHARED_SRC = /(?:^@stylexjs\/stylex$|\/styles\/(?:app\.stylex|ui|kit)$|(?:^|\/)base$|\/shell\.stylex$|\/marker\.stylex$)/
const refCount = (ast: N, name: string): number => {
  let n = 0
  traverse(ast, { Program(path: N) { n = path.scope.getBinding(name)?.referencePaths.length ?? 0; path.stop() } })
  return n
}

const usesStylex = (file: string, source: string) => {
  const p = resolveSource(file, source)
  return !!p && /\.(ts|tsx)$/.test(p) && readFileSync(p, 'utf8').includes(STYLEX_PKG)
}
const PURE_INIT = new Set(['StringLiteral', 'NumericLiteral', 'TemplateLiteral', 'ObjectExpression', 'MemberExpression', 'Identifier', 'TSAsExpression'])

function fixImports(code: string, before: string, file: string, root: string, needCn: boolean): string {
  const ast = parse(code); const astBefore = parse(before)
  const edits: { start: number; end: number; text: string }[] = []
  for (const st of ast.program.body) {
    if (st.type !== 'ImportDeclaration' || !(SHARED_SRC.test(st.source.value) || usesStylex(file, st.source.value))) continue
    const dead = st.specifiers.filter((s: N) => refCount(astBefore, s.local.name) > 0 && refCount(ast, s.local.name) === 0 && !(s.local.name === 'stylex' && code.includes('stylex.')))
    if (dead.length === 0) continue
    if (dead.length === st.specifiers.length) { edits.push({ start: st.start, end: code[st.end] === '\n' ? st.end + 1 : st.end, text: '' }); continue }
    const kept = st.specifiers.filter((s: N) => !dead.includes(s))
    if (kept.some((s: N) => s.type !== 'ImportSpecifier')) continue // default/namespace bersama: biarkan
    edits.push({ start: st.specifiers[0].start, end: st.specifiers[st.specifiers.length - 1].end, text: kept.map((s: N) => text(code, s)).join(', ') })
  }
  // const tingkat atas yang hanya dipakai gaya yang sudah pindah (mis. MOBILE = '@media ...')
  for (const st of ast.program.body) {
    if (st.type !== 'VariableDeclaration' || st.declarations.length !== 1) continue
    const d = st.declarations[0]
    if (d.id.type !== 'Identifier' || !d.init || !PURE_INIT.has(d.init.type)) continue
    if (refCount(astBefore, d.id.name) > 0 && refCount(ast, d.id.name) === 0) edits.push({ start: st.start, end: code[st.end] === '\n' ? st.end + 1 : st.end, text: '' })
  }
  if (needCn && !ast.program.body.some((st: N) => st.type === 'ImportDeclaration' && st.specifiers.some((s: N) => s.local.name === 'cn'))) {
    const imports = ast.program.body.filter((st: N) => st.type === 'ImportDeclaration')
    let rel = relative(dirname(file), join(root, 'src/ui/cn')).split('\\').join('/')
    if (!rel.startsWith('.')) rel = `./${rel}`
    const at = imports.length ? imports[imports.length - 1].end : 0
    edits.push({ start: at, end: at, text: `${imports.length ? '\n' : ''}import { cn } from '${rel}'${imports.length ? '' : '\n'}` })
  }
  let out = code
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end)
  return out
}

// ---------- CLI ----------

function listFiles(p: string): string[] {
  if (!existsSync(p)) return []
  if (statSync(p).isFile()) return [p]
  return readdirSync(p).sort().flatMap((f) => (f === 'node_modules' ? [] : listFiles(join(p, f))))
}

export function run(args: string[], root: string): Report[] {
  const flags = new Set(args.filter((a) => a.startsWith('--')))
  const targets = args.filter((a) => !a.startsWith('--'))
  const files = (targets.length ? targets : ['src']).flatMap((t) => listFiles(resolve(root, t))).filter((f) => /\.tsx?$/.test(f))
  const reports: Report[] = []
  for (const f of files) {
    const code = readFileSync(f, 'utf8')
    if (!code.includes(STYLEX_PKG)) continue
    if (/\.stylex\.ts$/.test(f) || /src\/styles\//.test(f.split('\\').join('/'))) continue // modul bersama: ditangani di Fase 4
    const { code: out, report } = transform(code, f, { root, components: flags.has('--components') })
    reports.push(report)
    if (flags.has('--write') && report.changed) writeFileSync(f, out)
  }
  return reports
}

export function summarize(reports: Report[]) {
  const sum = (pick: (r: Report) => Record<string, number>) => {
    const t: Record<string, number> = {}
    for (const r of reports) for (const [k, v] of Object.entries(pick(r))) t[k] = (t[k] ?? 0) + v
    return Object.entries(t).sort((a, b) => b[1] - a[1])
  }
  return {
    files: reports.length,
    filesChanged: reports.filter((r) => r.changed).length,
    callsTotal: reports.reduce((a, r) => a + r.calls.total, 0),
    callsConverted: reports.reduce((a, r) => a + r.calls.converted, 0),
    entriesTotal: reports.reduce((a, r) => a + r.entries.total, 0),
    entriesConverted: reports.reduce((a, r) => a + r.entries.converted, 0),
    xstyle: reports.reduce((a, r) => a + r.xstyle, 0),
    callLeft: sum((r) => r.calls.left),
    entryLeft: sum((r) => r.entries.left),
    keyframes: reports.flatMap((r) => r.keyframes.map((k) => ({ file: r.file, ...k }))),
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const args = process.argv.slice(2)
  const root = resolve(import.meta.dirname, '../..')
  if (!args.includes('--dry') && !args.includes('--write')) { console.error('pakai --dry atau --write'); process.exit(2) }
  const reports = run(args, root)
  const s = summarize(reports)
  if (args.includes('--json')) console.log(JSON.stringify({ summary: s, reports }, null, 2))
  else {
    for (const r of reports) {
      if (args.includes('--verbose') || r.calls.total || r.entries.total) console.log(`${r.file}: panggilan ${r.calls.converted}/${r.calls.total}, entri ${r.entries.converted}/${r.entries.total}${r.xstyle ? `, xstyle ${r.xstyle}` : ''}`)
    }
    console.log(`\nberkas ${s.files} (berubah ${s.filesChanged}); panggilan ${s.callsConverted}/${s.callsTotal}; entri ${s.entriesConverted}/${s.entriesTotal}; xstyle ${s.xstyle}`)
    console.log('alasan panggilan tersisa:', s.callLeft.slice(0, 15).map(([k, v]) => `${k}=${v}`).join(', '))
    console.log('alasan entri tersisa:', s.entryLeft.slice(0, 15).map(([k, v]) => `${k}=${v}`).join(', '))
    console.log('keyframes:', s.keyframes.map((k) => `${k.file}:${k.name}`).join(', '))
  }
}
