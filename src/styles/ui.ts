// Gaya StyleX bersama pengganti utilitas Tailwind app (text-*, font-*, rule-*, enter, pop, fade-in, tick, sr-only, truncate).
// Pakai: {...stylex.props(t.caption, fw.title, s.local)}. Utilitas yang butuh selektor anak/@property tetap kelas CSS biasa
// berawalan nm- di src/formwork/tokens.css (nm-glass, nm-map-float, nm-divide-rule, nm-scroll-fade-x, nm-scroll-fade-y);
// gabungkan dengan withClass().
import * as stylex from '@stylexjs/stylex'
const bp = { reduce: '@media (prefers-reduced-motion: reduce)' } as const

// Skala teks app (tokens.css): ukuran + tinggi baris (+ tracking untuk judul)
export const t = stylex.create({
  micro: { fontSize: 'var(--text-micro)', lineHeight: 'var(--text-micro--line-height)' },
  caption: { fontSize: 'var(--text-caption)', lineHeight: 'var(--text-caption--line-height)' },
  body: { fontSize: 'var(--text-body)', lineHeight: 'var(--text-body--line-height)' },
  /** 14/20 tetap di ponsel (t.body jadi 15/22 di bawah lg): teks sekunder, subjudul */
  secondary: { fontSize: 'var(--text-secondary)', lineHeight: 'var(--text-secondary--line-height)' },
  bodyLg: { fontSize: 'var(--text-body-lg)', lineHeight: 'var(--text-body-lg--line-height)' },
  title: { fontSize: 'var(--text-title)', lineHeight: 'var(--text-title--line-height)', letterSpacing: 'var(--text-title--letter-spacing)' },
  detail: { fontSize: 'var(--text-detail)', lineHeight: 'var(--text-detail--line-height)', letterSpacing: 'var(--text-detail--letter-spacing)' },
  page: { fontSize: 'var(--text-page)', lineHeight: 'var(--text-page--line-height)', letterSpacing: 'var(--text-page--letter-spacing)' },
  value: { fontSize: 'var(--text-value)', lineHeight: 'var(--text-value--line-height)', letterSpacing: 'var(--text-value--letter-spacing)' },
  wall: { fontSize: 'var(--text-wall)', lineHeight: 'var(--text-wall--line-height)', letterSpacing: 'var(--text-wall--letter-spacing)' },
})

export const fw = stylex.create({
  body: { fontWeight: 'var(--font-weight-body)' },
  title: { fontWeight: 'var(--font-weight-title)' },
  figure: { fontWeight: 'var(--font-weight-figure)' },
})

const kEnter = stylex.keyframes({ from: { opacity: 0, transform: 'translateY(var(--motion-enter-y))' } })
const kPop = stylex.keyframes({ from: { opacity: 0, transform: 'scale(0.97)' } })
const kFade = stylex.keyframes({ from: { opacity: 0 } })
const kTick = stylex.keyframes({ from: { opacity: 0.4, transform: 'translateY(2px)' } })

const treeLine = { content: "''", position: 'absolute', left: 'var(--tree-x, 10px)', backgroundColor: 'var(--rule-color)' } as const

export const u = stylex.create({
  // Animasi masuk bertahap: indeks lewat enterDelay(i) (src/formwork/styles.ts), dibatasi 8 langkah
  // fill backwards, bukan both: fill maju permanen membuat stacking context abadi
  enter: { animationName: { default: kEnter, [bp.reduce]: 'none' }, animationDuration: 'var(--motion-dur-base)', animationTimingFunction: 'var(--motion-ease-out)', animationFillMode: 'backwards', animationDelay: 'calc(min(var(--i, 0), 8) * var(--motion-stagger))' },
  pop: { animationName: { default: kPop, [bp.reduce]: 'none' }, animationDuration: 'var(--motion-dur-pop)', animationTimingFunction: 'var(--motion-ease-out)', animationFillMode: 'backwards', transformOrigin: 'var(--pop-origin, top right)' },
  fadeIn: { animationName: { default: kFade, [bp.reduce]: 'none' }, animationDuration: 'var(--motion-dur-swap)', animationTimingFunction: 'var(--motion-ease-out)', animationFillMode: 'backwards' },
  tick: { animationName: { default: kTick, [bp.reduce]: 'none' }, animationDuration: 'var(--motion-dur-swap)', animationTimingFunction: 'var(--motion-ease-out)', animationFillMode: 'backwards' },
  // Longhand, bukan borderTop: StyleX membuang shorthand border* tanpa error (tests/properties/stylexShorthand.prop.test.ts)
  ruleT: { borderTopWidth: 'var(--rule-w)', borderTopStyle: 'solid', borderTopColor: 'var(--rule-color)' },
  ruleB: { borderBottomWidth: 'var(--rule-w)', borderBottomStyle: 'solid', borderBottomColor: 'var(--rule-color)' },
  ruleL: { borderLeftWidth: 'var(--rule-w)', borderLeftStyle: 'solid', borderLeftColor: 'var(--rule-color)' },
  ruleR: { borderRightWidth: 'var(--rule-w)', borderRightStyle: 'solid', borderRightColor: 'var(--rule-color)' },
  // Siku pohon: --tree-x posisi garis tegak, --tree-w panjang garis datar
  treeMid: {
    position: 'relative',
    '::before': { ...treeLine, top: 0, bottom: 0, width: 'var(--rule-w)' },
    '::after': { ...treeLine, top: '50%', width: 'var(--tree-w, 8px)', height: 'var(--rule-w)' },
  },
  treeLast: {
    position: 'relative',
    '::before': { ...treeLine, top: 0, height: '50%', width: 'var(--rule-w)' },
    '::after': { ...treeLine, top: '50%', width: 'var(--tree-w, 8px)', height: 'var(--rule-w)' },
  },
  // Pemisah · sebagai teks semu (ikut terpotong elipsis, tidak dibacakan)
  metaSep: { '::before': { content: "'·' / ''", marginInline: '0.25rem', color: 'var(--color-text-secondary)' } },
  srOnly: { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap', borderWidth: 0 },
  truncate: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
})

/** Gabung kelas CSS global (nm-*, kelas pihak ketiga) ke hasil stylex.props(). */
export function withClass<P extends { className?: string }>(cls: string | false | null | undefined, props: P): P {
  if (!cls) return props
  return { ...props, className: props.className ? `${props.className} ${cls}` : cls }
}
