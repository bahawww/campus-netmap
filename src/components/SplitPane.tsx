import { useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode, type Ref } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Kbd } from '@astryxdesign/core/Kbd'
import { ArrowLeft, ChevronRight } from '../icons'
import { durations, easings, prefersReducedMotion } from '../formwork/motionTokens'
import { onLinkClick } from '../router'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { t, fw, u, withClass } from '../styles/ui'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { EmptyFigure, type FigureName } from './EmptyFigure'

// Panel terbelah gaya Linear/Mail: daftar di kiri (gulir sendiri), detail di kanan. Di bawah lg keduanya jadi dua tampilan
// bergantian (showDetail) dengan tombol kembali. Posisi gulir daftar dijaga saat detail menutupnya.
// band: pita halaman di atas kedua kolom (PageHeader density="compact" + tab), dipisah garis rambut.
// Pita, kepala daftar, dan isi baris berbagi satu inset kiri (--split-x, tokens.css), jadi h1, label daftar, dan lead baris segaris;
// inset dan padding atas pita sama dengan talang konten Shell, jadi h1 duduk di x/y yang sama dengan halaman bukan terbelah.
export function SplitPane({
  listLabel,
  detailLabel,
  listHeader,
  list,
  detail,
  detailRef,
  detailKey,
  showDetail,
  onBack,
  backLabel,
  band,
  listKey,
}: {
  listLabel: string
  detailLabel: string
  listHeader: ReactNode
  list: ReactNode
  detail: ReactNode
  detailRef: Ref<HTMLElement> & { current: HTMLElement | null }
  detailKey: string // berganti saat seleksi berganti: gulir detail kembali ke atas
  showDetail: boolean // layar sempit: tampilkan detail, sembunyikan daftar
  onBack: () => void
  backLabel: string
  band?: ReactNode
  listKey?: string // berganti saat saringan/urutan berganti: daftar digulir kembali ke atas supaya hasil pertama terlihat
}) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const glideRef = useRef<HTMLDivElement>(null)
  const saved = useRef(0)
  const firstKey = useRef(true)

  // Elemen display:none kehilangan scrollTop; simpan saat daftar terlihat, pulihkan saat daftar kembali
  useLayoutEffect(() => {
    if (!showDetail && scrollRef.current) scrollRef.current.scrollTop = saved.current
  }, [showDetail])
  useLayoutEffect(() => { detailRef.current?.scrollTo(0, 0) }, [detailKey, detailRef])
  const prevListKey = useRef(listKey)
  useLayoutEffect(() => {
    if (prevListKey.current === listKey) return
    prevListKey.current = listKey
    saved.current = 0
    scrollRef.current?.scrollTo(0, 0)
  }, [listKey])

  // M5 detail-enter: isi detail memudar masuk saat seleksi berganti. Hanya opacity (detail bisa memuat peta), tanpa remount.
  useEffect(() => {
    if (firstKey.current) { firstKey.current = false; return }
    const el = detailRef.current
    if (!el || prefersReducedMotion() || typeof el.animate !== 'function') return
    const a = el.animate({ opacity: [0, 1] }, { duration: parseInt(durations.swap), easing: easings.out })
    return () => a.cancel()
  }, [detailKey, detailRef])

  // M2 split-glide: satu lapisan sorotan meluncur ke baris terpilih lewat clip-path (tanpa tween tinggi).
  // Diukur ulang saat seleksi, ukuran, atau isi daftar berubah. Posisi pertama tanpa luncuran.
  useLayoutEffect(() => {
    const box = listRef.current
    const layer = glideRef.current
    if (!box || !layer) return
    let raf = 0
    const place = () => {
      raf = 0
      const sel = box.querySelector<HTMLElement>('[role=option][aria-selected=true]')
      if (!sel || sel.offsetParent === null) {
        layer.style.opacity = '0'
        delete box.dataset.glideReady
        delete layer.dataset.glideAnim
        return
      }
      const b = box.getBoundingClientRect()
      const rect = sel.getBoundingClientRect()
      const top = rect.top - b.top
      layer.style.clipPath = `inset(${top}px 0.5rem ${Math.max(0, b.height - top - rect.height)}px 0.5rem round var(--radius-ctl))`
      layer.style.opacity = '1'
      if (box.dataset.glideReady === undefined) {
        box.dataset.glideReady = ''
        requestAnimationFrame(() => { layer.dataset.glideAnim = '' })
      }
    }
    const schedule = () => { if (!raf) raf = requestAnimationFrame(place) }
    place()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null
    ro?.observe(box)
    const mo = typeof MutationObserver === 'function' ? new MutationObserver(schedule) : null
    mo?.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-selected'] })
    return () => { ro?.disconnect(); mo?.disconnect(); if (raf) cancelAnimationFrame(raf) }
  }, [detailKey, showDetail])

  return (
    // M3: di bawah lg (ponsel, tablet) tidak ada scroll bersarang: daftar dan detail ikut scroll halaman.
    // Mulai lg baru dua kolom dengan scroll masing-masing.
    <div data-split {...stylex.props(s.root)}>
      {band && <SplitBand hideNarrow={showDetail}>{band}</SplitBand>}
      <div {...stylex.props(s.cols)}>
        {/* Lebar daftar = 22rem/24rem isi + 2 x 0,75rem: inset 2rem (sm+) tidak memotong meta baris yang muat di inset 1,25rem */}
        <section
          aria-label={listLabel}
          {...stylex.props(showDetail ? s.listHidden : s.list)}
        >
          <div {...stylex.props(s.listHeader, s.ruleB)}>{listHeader}</div>
          <div
            ref={scrollRef}
            onScroll={(e) => { if (!showDetail) saved.current = e.currentTarget.scrollTop }}
            {...stylex.props(s.scroll)}
          >
            {/* Lapisan luncur membentang setinggi daftar (wadah relatif), di bawah baris (z negatif dalam konteks z-0) */}
            <div ref={listRef} {...stylex.props(s.listBox)}>
              <div
                ref={glideRef}
                aria-hidden="true"
                {...stylex.props(s.glide)}
              />
              {list}
            </div>
            {/* M2: ruang di bawah daftar setinggi tombol bulat bar bawah yang naik, supaya baris terakhir tidak tertutup */}
            <div aria-hidden="true" {...stylex.props(s.spacer)} />
          </div>
        </section>
        <section
          ref={detailRef}
          tabIndex={-1}
          aria-label={detailLabel}
          {...stylex.props(s.detail, !showDetail && s.detailHidden)}
        >
          <div {...stylex.props(s.back, s.ruleB)}>
            <Button label={backLabel} variant="ghost" size="md" icon={<ArrowLeft aria-hidden="true" size={16} />} onClick={onBack} />
          </div>
          {detail}
          <div aria-hidden="true" {...stylex.props(s.spacer)} />
        </section>
      </div>
    </div>
  )
}

// Pita halaman panel terbelah. Diekspor terpisah untuk halaman yang tabnya berganti antara tampilan terbelah dan bukan
// (Alarm, Akses): pita dipasang di luar SplitPane supaya TabList tidak remount dan garis tabnya tetap meluncur.
// Tab di dalam pita duduk rata di garis rambut bawahnya (pb-0) dan ditarik sebesar padding tab (--spacing-3 Astryx, bisa
// dirapatkan lokal di TabList) supaya teks tab pertama segaris dengan h1. hideNarrow: di bawah lg dengan detail terbuka, pita disembunyikan.
export function SplitBand({ hideNarrow, children }: { hideNarrow?: boolean; children: ReactNode }) {
  return (
    <div {...withClass('nm-band-tabs', stylex.props(s.band, hideNarrow && s.bandHidden))}>
      {children}
    </div>
  )
}

// Detail kosong (D10): figur, judul, deskripsi, dan petunjuk tombol, titik tengah di sekitar 40% tinggi panel.
export function SplitEmpty({ figure, label, title, description }: { figure: FigureName; label: string; title: string; description?: ReactNode }) {
  return (
    <div {...stylex.props(s.empty)}>
      <div {...stylex.props(s.emptyBody)}>
        <EmptyFigure name={figure} label={label} page surface="var(--color-bg)" />
        <p {...stylex.props(t.title, fw.title, s.fg)}>{title}</p>
        {description && <p {...stylex.props(s.desc, t.body, s.muted)}>{description}</p>}
        <p {...stylex.props(s.hint, t.caption, s.muted)}>
          <Kbd keys="j" /> <Kbd keys="k" /> atau panah untuk berpindah
        </p>
      </div>
    </div>
  )
}

// Baris daftar: tautan sungguhan (bisa dibuka di tab baru) berperan option. Tabindex berjalan (roving) dari useSplitNav;
// content-visibility membuat daftar panjang (500 alarm) murah tanpa virtualisasi, dan fokus/gulir tetap bekerja.
// tree: anak di bawah induk (mis. alarm terdampak), siku garis rambut di indentasi 20px. Lead baris = titik 8px rata kiri.
export function SplitOption({ id, href, selected, tabbable, rule, pending, tree, twoLine, lead, children, className, xstyle }: {
  id: string
  href: string
  selected: boolean
  tabbable: boolean
  rule?: stylex.StyleXStyles // warna garis kiri saat tidak terpilih (mis. status alarm)
  pending?: string // status op tertunda (data-pending): garis putus = belum dikonfirmasi server
  tree?: 'mid' | 'last'
  lead?: string // lebar elemen lead (ikon/titik/avatar + jarak) sebelum teks judul: pemisah baris mulai di tepi teks, bukan tepi lead
  twoLine?: boolean // judul + meta: baris ponsel min 72 (satu baris min 56)
  children: ReactNode
  className?: string
  xstyle?: stylex.StyleXStyles
}) {
  return (
    <a
      data-id={id}
      data-pending={pending}
      href={href}
      role="option"
      aria-selected={selected}
      tabIndex={tabbable ? 0 : -1}
      style={lead ? ({ '--row-lead': lead } as CSSProperties) : undefined}
      onClick={(e) => onLinkClick(e)}
      {...withClass(className, stylex.props(
        s.option,
        s.optionRule,
        selected ? s.optionOn : [s.optionOff, rule],
        // Siku: garis tegak tepat di bawah pusat titik lead induk (isi mulai di --split-x, titik 8px rata kiri: pusat +4px dari
        // tepi isi = --split-x + 1px di kotak padding setelah garis kiri 3px); garis datar 12px berhenti ~4px sebelum titik anak (indentasi 20px).
        tree ? [tree === 'mid' ? u.treeMid : u.treeLast, s.optionTree] : s.optionFlat, // isi mulai tepat di --split-x setelah garis kiri 3px
        s.optionDrill,
        twoLine && s.optionTwo,
        xstyle,
      ))}
    >
      {children}
      {/* Layar sempit: baris membuka halaman detail, jadi diberi chevron seperti daftar iOS (Akun) */}
      <ChevronRight aria-hidden="true" size={20} {...stylex.props(s.drill)} />
    </a>
  )
}

export function ListSkeleton({ rows = 8, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label} {...stylex.props(s.skel)}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} {...stylex.props(s.skelRow, s.ruleB)}>
          <Skeleton width="67%" height={16} />
          <Skeleton width="50%" height={14} />
        </div>
      ))}
      <span {...stylex.props(u.srOnly)}>{label}</span>
    </div>
  )
}

// StyleX membuang shorthand borderBottom/borderRight: garis rambut ditulis per sisi
const s = stylex.create({
  ruleB: { borderBottomWidth: 'var(--rule-w)', borderBottomStyle: 'solid', borderBottomColor: 'var(--rule-color)' },
  root: {
    display: { default: 'flex', [bp.print]: 'block' },
    minHeight: 0,
    width: '100%',
    minWidth: 0,
    flexDirection: 'column',
    backgroundColor: 'var(--split-bg)',
    height: { default: null, [bp.lg]: '100%', [bp.print]: 'auto' },
  },
  cols: {
    display: { default: 'flex', [bp.print]: 'block' },
    minWidth: 0,
    flex: 1,
    minHeight: { default: null, [bp.lg]: 0 },
  },
  list: {
    display: { default: 'flex', [bp.print]: 'none' },
    minHeight: 0,
    minWidth: 0,
    flex: { default: 1, [bp.lg]: 'none' },
    flexDirection: 'column',
    width: { default: null, [bp.lg]: '23.5rem', [bp.xl]: '25.5rem' },
    borderRightWidth: { default: null, [bp.lg]: 'var(--rule-w)' },
    borderRightStyle: { default: null, [bp.lg]: 'solid' },
    borderRightColor: { default: null, [bp.lg]: 'var(--rule-color)' },
  },
  listHidden: {
    display: { default: 'flex', [bp.maxLg]: 'none', [bp.print]: 'none' },
    minHeight: 0,
    minWidth: 0,
    flex: { default: 1, [bp.lg]: 'none' },
    flexDirection: 'column',
    width: { default: null, [bp.lg]: '23.5rem', [bp.xl]: '25.5rem' },
    borderRightWidth: { default: null, [bp.lg]: 'var(--rule-w)' },
    borderRightStyle: { default: null, [bp.lg]: 'solid' },
    borderRightColor: { default: null, [bp.lg]: 'var(--rule-color)' },
  },
  listHeader: { display: 'flex', flexShrink: 0, flexDirection: 'column', gap: '0.5rem', paddingInline: 'var(--split-x)', paddingBlock: '0.75rem' },
  // relative: elemen sr-only (absolute) di dalamnya tidak lolos dari klip dan memanjangkan penggulir luar
  scroll: {
    position: 'relative',
    minHeight: { default: null, [bp.lg]: 0 },
    flex: { default: null, [bp.lg]: 1 },
    overflowY: { default: null, [bp.lg]: 'auto' },
    overscrollBehavior: { default: null, [bp.lg]: 'contain' },
  },
  listBox: { position: 'relative', zIndex: 0 },
  glide: {
    pointerEvents: 'none',
    position: 'absolute',
    inset: 0,
    zIndex: -10,
    backgroundColor: c.surfaceAccent,
    opacity: 0,
    transitionProperty: { default: null, ':is([data-glide-anim])': 'clip-path' },
    transitionDuration: { default: null, ':is([data-glide-anim])': motion.glide },
    transitionTimingFunction: { default: null, ':is([data-glide-anim])': motion.ease },
    display: { default: null, [bp.print]: 'none' },
  },
  spacer: { height: '2rem', display: { default: null, [bp.lg]: 'none', [bp.print]: 'none' } },
  detail: {
    position: 'relative',
    overscrollBehavior: { default: null, [bp.lg]: 'contain' },
    minWidth: 0,
    flex: 1,
    outlineStyle: { default: null, ':focus': 'none' },
    minHeight: { default: null, [bp.lg]: 0 },
    overflowY: { default: null, [bp.lg]: 'auto', [bp.print]: 'visible' },
    overflowX: { default: null, [bp.print]: 'visible' },
  },
  detailHidden: { display: { default: null, [bp.maxLg]: 'none', [bp.print]: 'block' } },
  back: {
    position: 'sticky',
    top: 0,
    zIndex: 10,
    backgroundColor: 'var(--split-bg)',
    padding: '0.5rem',
    display: { default: null, [bp.lg]: 'none', [bp.print]: 'none' },
  },
  // Pita, kolom, dan tombol kembali satu permukaan halaman terbelah (--split-bg): tanpa pita dua warna
  band: {
    display: 'flex',
    flexShrink: 0,
    backgroundColor: 'var(--split-bg)',
    flexDirection: 'column',
    gap: '0.75rem',
    borderBottomWidth: { default: 'var(--rule-w)', [bp.print]: 0 },
    borderBottomStyle: 'solid',
    borderBottomColor: 'var(--rule-color)',
    paddingInline: 'var(--split-x)',
    paddingTop: { default: '1rem', [bp.sm]: '1.5rem' },
    paddingBottom: { default: '0.75rem', ':has(.astryx-tab-list)': 0 },
  },
  bandHidden: { display: { default: 'flex', [bp.maxLg]: 'none' } },
  empty: { display: 'grid', minHeight: '100%', gridTemplateRows: '2fr auto 3fr', paddingInline: '1.5rem', paddingBlock: '2rem' },
  emptyBody: { gridRowStart: 2, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem', textAlign: 'center' },
  fg: { color: c.fg },
  muted: { color: c.muted },
  desc: { maxWidth: '24rem' },
  hint: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  // Pemisah baris = gradien selebar garis rambut, mulai sejajar TEKS (--split-x + --row-lead: lebar ikon/titik/avatar + jarak, diisi tiap daftar) dan berhenti di tepi baris; border akan mulai di tepi pil.
  // Baris terakhir tanpa garis (tidak dobel dengan tepi bawah/navbar). Longhand saja: shorthand background dibuang StyleX.
  optionRule: {
    backgroundImage: { default: 'linear-gradient(var(--rule-color), var(--rule-color))', ':last-of-type': 'none' },
    backgroundRepeat: 'no-repeat',
    backgroundSize: 'calc(100% - var(--split-x) + 0.5rem - var(--row-lead, 0px)) var(--rule-w)',
    backgroundPosition: 'right bottom',
  },
  option: {
    display: 'block',
    minHeight: { default: '2.75rem', [bp.maxLg]: '3.5rem' },
    // Pilihan ala iOS: pil isian bersudut kontrol, tersisip 8 px dari tepi kolom (tanpa garis aksen kiri). Garis kiri 3 px
    // transparan dipertahankan supaya geometri siku pohon tetap.
    marginInline: '0.5rem',
    borderLeftStyle: 'solid',
    '--opt-bl': '3px',
    borderLeftWidth: 'var(--opt-bl)',
    borderLeftColor: 'transparent',
    paddingBlock: { default: '0.5rem', [bp.maxLg]: '0.75rem' },
    paddingRight: 'calc(var(--split-x) - 0.5rem)',
    transitionProperty: 'background-color',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    containIntrinsicSize: 'auto 4rem',
    contentVisibility: 'auto',
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': -2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  // Sudut hanya pada baris terpilih: garis pemisah baris biasa tetap lurus (border bawah di elemen bersudut melengkung di ujungnya)
  optionOn: { backgroundColor: c.surfaceAccent, borderRadius: r.ctl, backgroundImage: 'none' },
  optionDrill: { position: 'relative', paddingRight: { default: 'calc(var(--split-x) - 0.5rem)', [bp.maxLg]: 'calc(var(--split-x) + 1.25rem)' } },
  optionTwo: { minHeight: { default: null, [bp.maxLg]: '4.5rem' } },
  drill: { display: { default: 'block', [bp.lg]: 'none' }, position: 'absolute', insetInlineEnd: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: c.muted, pointerEvents: 'none' },
  optionOff: {
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: 'var(--fill-tertiary)' } },
  },
  // Siku: garis tegak tepat di bawah pusat titik lead induk (isi mulai di --split-x, titik 8px rata kiri: pusat +4px dari
  // tepi isi = --split-x + 1px di kotak padding setelah garis kiri 3px); garis datar 12px berhenti ~4px sebelum titik anak (indentasi 20px).
  optionTree: { paddingLeft: 'calc(var(--split-x) + 20px - var(--opt-bl) - 0.5rem)', '--tree-w': '12px', '--tree-x': 'calc(var(--split-x) + 1px - 0.5rem - var(--rule-w) / 2)' },
  optionFlat: { paddingLeft: 'calc(var(--split-x) - var(--opt-bl) - 0.5rem)' },
  skel: { display: 'flex', flexDirection: 'column' },
  skelRow: { display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingInline: 'var(--split-x)', paddingBlock: '0.75rem' },
})
