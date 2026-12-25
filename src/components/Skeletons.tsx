import { Skeleton } from '../ui'

const LOG_SKEL_WIDTHS = ['52%', '44%', '60%', '38%', '56%', '48%'] as const

// Kerangka muat per layar: bentuknya meniru konten asli (grid 4px), tanpa dekorasi baru.
// TableSkeleton dipakai tab Log aktivitas (Access.tsx): desktop = kepala kolom 40 + pita hari 32 + baris 48 (waktu, avatar 24,
// kalimat, tag jenis, chevron) + kaki; ponsel (< lg) = judul hari + baris 64 (avatar 32, kalimat + meta) + kaki tanpa kartu.
export function TableSkeleton({ rows = 5, cols: _cols = 4, label = 'Memuat tabel…' }: { rows?: number; cols?: number; label?: string }) {
  return (
    <div role="status" aria-label={label}>
      <div className="hidden lg:block">
        <div className="flex h-10 items-center gap-4 pr-4 pl-6 rule-b">
          <div className="w-14 shrink-0"><Skeleton width={36} height={12} radius={1} /></div>
          <div className="min-w-0 flex-1"><Skeleton width={56} height={12} radius={1} /></div>
          <div className="w-24 shrink-0"><Skeleton width={36} height={12} radius={1} /></div>
          <div aria-hidden="true" className="w-4 shrink-0" />
        </div>
        <div className="flex h-8 items-center bg-surface-subtle px-6 rule-b">
          <Skeleton width={132} height={12} radius={1} />
        </div>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex min-h-12 items-center gap-4 py-2 pr-4 pl-6 rule-b">
            <div className="w-14 shrink-0"><Skeleton width={36} height={12} radius={1} index={r} /></div>
            <div className="inline-flex shrink-0 overflow-hidden rounded-full"><Skeleton width={24} height={24} radius={0} index={r} /></div>
            <div className="min-w-0 flex-1"><Skeleton width={LOG_SKEL_WIDTHS[r % LOG_SKEL_WIDTHS.length]} height={12} radius={1} index={r} /></div>
            <div className="w-24 shrink-0"><div className="inline-flex overflow-hidden rounded-badge"><Skeleton width={52} height={20} radius={0} index={r} /></div></div>
            <div aria-hidden="true" className="w-4 shrink-0" />
          </div>
        ))}
        <div className="flex items-center px-6 py-3">
          <div className="flex h-4 items-center"><Skeleton width={240} height={12} radius={1} index={rows} /></div>
        </div>
      </div>

      <div className="lg:hidden">
        <div className="flex items-center pt-4 pb-1">
          <div className="flex h-4 items-center"><Skeleton width={132} height={12} radius={1} /></div>
        </div>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex items-start gap-3 py-3 rule-b">
            <div className="inline-flex shrink-0 overflow-hidden rounded-full"><Skeleton width={32} height={32} radius={0} index={r} /></div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div className="flex h-5 items-center"><Skeleton width={LOG_SKEL_WIDTHS[r % LOG_SKEL_WIDTHS.length]} height={16} radius={1} index={r} /></div>
              <div className="flex h-4 items-center"><Skeleton width={96} height={12} radius={1} index={r} /></div>
            </div>
          </div>
        ))}
        <div className="py-4">
          <div className="flex h-4 items-center"><Skeleton width={220} height={12} radius={1} index={rows} /></div>
        </div>
      </div>

      <span className="sr-only">{label}</span>
    </div>
  )
}

// Kerangka tabel SLA (Laporan, di dalam @container kartu): kolom dan tinggi baris menyamai RowsView
// (daftar 80 + garis = 81 px di <@4xl; tabel kepala 40 + baris 60 + garis = 61 px dan baris akhir 60 px di @4xl).
const SLA_COLS = '176px minmax(248px,1fr) 120px 88px 160px 120px 104px 40px'

export function SlaRowsSkeleton({ rows, head = true, label }: { rows: number; head?: boolean; label: string }) {
  return (
    <div role="status" aria-label={label}>
      <div className="hidden overflow-x-auto overflow-y-clip border-t border-line @4xl:block">
        {head && (
          <div className="grid h-10 items-center border-b border-line" style={{ gridTemplateColumns: SLA_COLS, minWidth: 1056 }}>
            <div className="pl-6 pr-4"><Skeleton className="h-3 w-14" /></div>
            <div className="flex items-center justify-between gap-2 px-4">
              <Skeleton className="h-3 w-10" />
              <Skeleton className="h-3 w-10" />
              <Skeleton className="h-3 w-10" />
            </div>
            <div className="flex justify-end px-4"><Skeleton className="h-3 w-12" /></div>
            <div className="flex justify-end px-4"><Skeleton className="h-3 w-10" /></div>
            <div className="px-4"><Skeleton className="h-3 w-24" /></div>
            <div className="flex justify-end px-4"><Skeleton className="h-3 w-16" /></div>
            <div className="flex justify-end px-4"><Skeleton className="h-3 w-14" /></div>
            <div className="px-4" />
          </div>
        )}
        {Array.from({ length: rows }, (_, r) => (
          <div
            key={r}
            className={r < rows - 1 ? 'box-content grid h-15 items-center border-b border-line' : 'grid h-15 items-center'}
            style={{ gridTemplateColumns: SLA_COLS, minWidth: 1056 }}
          >
            <div className="flex flex-col gap-1 pl-6 pr-4">
              <Skeleton index={r} className="h-4 w-16" />
              <Skeleton index={r} className="h-3 w-28" />
            </div>
            <div className="px-4"><Skeleton index={r} radius={1} className="h-6 w-full" /></div>
            <div className="flex flex-col items-end gap-1 px-4">
              <Skeleton index={r} className="h-4 w-14" />
              <Skeleton index={r} className="h-3 w-20" />
            </div>
            <div className="flex justify-end px-4"><Skeleton index={r} className="h-4 w-6" /></div>
            <div className="px-4"><Skeleton index={r} className="h-4 w-12" /></div>
            <div className="flex justify-end px-4"><Skeleton index={r} className="h-4 w-14" /></div>
            <div className="flex justify-end px-4"><Skeleton index={r} className="h-4 w-8" /></div>
            <div className="flex justify-end px-4"><Skeleton index={r} className="h-4 w-4" /></div>
          </div>
        ))}
      </div>
      <div className="flex flex-col @4xl:hidden">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex flex-col gap-2 border-t border-line pt-3 pb-4 sm:px-6">
            <div className="flex h-5 items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <Skeleton index={r} className="h-4 w-16" />
                <Skeleton index={r} className="h-3 w-14" />
              </div>
              <Skeleton index={r} className="h-4 w-14 shrink-0" />
            </div>
            {head ? <Skeleton index={r} radius={1} className="h-6 w-full" /> : <Skeleton index={r} className="h-3 w-40" />}
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  )
}

const PANEL_TREE_WIDTHS = [104, 40, 44, 40, 32, 32, 112, 40, 44] as const
const PANEL_TOGGLE_WIDTHS = [52, 100, 92] as const
const PANEL_CHIP_WIDTHS = [92, 96, 148, 96, 80, 124] as const
const PANEL_ATTN_WIDTHS = [68, 60] as const

export function PanelSkeleton({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex h-full min-h-0 flex-col bg-transparent">
      {/* Kepala panel: kolom cari sm (32 px, pil) + tombol tutup panel (32 px) + satu baris ringkasan status (16 px) */}
      <div className="flex-none px-4 pt-4 pb-2">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <Skeleton width="100%" radius={4} className="h-ctl-sm" />
          </div>
          <Skeleton radius={4} className="h-ctl-sm w-8 shrink-0 coarse:w-11" />
        </div>
        <div className="mt-3">
          <Skeleton width="75%" height={16} radius={1} />
        </div>
      </div>

      {/* Isi panel: pohon gedung (9 baris x 32 px), sakelar lapisan (tombol setelan + 3 baris x 32 px + keterangan), dan chip jenis perangkat (28 px) */}
      <div className="min-h-0 flex-1 overflow-hidden px-4 pt-2 pb-4">
        <div className="-mx-2 flex flex-col">
          {PANEL_TREE_WIDTHS.map((w, i) => (
            <div key={i} className="flex h-8 items-center gap-2 rounded-inset px-2">
              <Skeleton width={16} height={16} radius={1} index={i} className="shrink-0" />
              <Skeleton width={w} height={16} radius={1} index={i} />
              <div className="ml-auto">
                <Skeleton width={i === 0 || i === 1 || i === 3 || i === 4 ? 48 : 16} height={16} radius={1} index={i} />
              </div>
            </div>
          ))}
        </div>

        <div className="-mx-2 mt-3 border-t border-line pt-3">
          <div className="mb-1 flex items-center justify-end px-1">
            <Skeleton radius={4} className="h-ctl-sm w-8 coarse:w-11" />
          </div>
          {PANEL_TOGGLE_WIDTHS.map((w, i) => (
            <div key={i} className="flex h-8 items-center gap-3 px-2">
              <Skeleton width={16} height={16} radius={1} index={i + 4} className="shrink-0" />
              <Skeleton width={w} height={16} radius={1} index={i + 4} />
              <div className="ml-auto">
                <Skeleton width={28} height={16} radius={4} index={i + 4} />
              </div>
            </div>
          ))}
          <div className="mt-1 flex flex-col px-2">
            <div className="flex h-4 items-center">
              <Skeleton width="90%" height={12} radius={1} index={7} />
            </div>
            <div className="flex h-4 items-center">
              <Skeleton width="35%" height={12} radius={1} index={7} />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 border-t border-line px-2 pt-3">
            {PANEL_CHIP_WIDTHS.map((w, i) => (
              <Skeleton key={i} width={w} height={28} radius={4} index={i + 8} />
            ))}
          </div>
        </div>

        <div className="-mx-2 mt-3 border-t border-line pt-3">
          {PANEL_ATTN_WIDTHS.map((w, i) => (
            <div key={i} className="flex h-8 items-center gap-3 px-2">
              <Skeleton width={8} height={8} radius={4} index={i + 14} className="shrink-0" />
              <Skeleton width={w} height={16} radius={1} index={i + 14} />
              <div className="ml-auto">
                <Skeleton width={76} height={16} radius={1} index={i + 14} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Kaki panel: titik status (8 px) + waktu sinkron (16 px), 41 px termasuk garis atas */}
      <div className="flex flex-none items-center gap-2 px-4 py-3 rule-t">
        <Skeleton width={8} height={8} radius={4} />
        <Skeleton width={160} height={16} radius={1} />
      </div>
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function DeviceHistorySkeleton() {
  return (
    <div role="status" aria-label="Memuat riwayat perangkat" className="rule-t mt-2 pt-2">
      <div className="flex h-5 items-center">
        <Skeleton width="85%" height={12} radius={1} />
      </div>
      <span className="sr-only">Memuat riwayat perangkat…</span>
    </div>
  )
}

export function MonitoringSkeleton() {
  return (
    <div role="status" aria-label="Memuat dashboard monitoring" className="flex flex-col gap-4 sm:gap-6">
      <div className="@container">
        <div className="grid grid-cols-2 gap-px border-y border-line bg-line @3xl:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className={`flex min-w-0 flex-col gap-1 bg-canvas py-3 pr-4 pl-4 @3xl:min-h-34 @3xl:gap-2 @3xl:py-5 @3xl:pr-6 @3xl:pl-6 @3xl:first:pl-0 @max-3xl:odd:pl-0${i === 4 ? ' @max-3xl:hidden' : ''}`}
            >
              <Skeleton index={i} width={96} height={16} radius={1} className="max-w-full" />
              <Skeleton index={i} width={80} height={32} radius={1} />
              <Skeleton index={i} width={128} height={16} radius={1} className="max-w-full" />
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-6 sm:mt-2 sm:gap-4">
        <div className="order-3 grid grid-cols-1 gap-6 sm:order-1 sm:gap-4 xl:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="flex flex-col overflow-clip rounded-card border border-line bg-surface max-sm:overflow-visible max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent"
            >
              <div className="flex flex-col px-6 pt-5 max-sm:px-0 max-sm:pt-0">
                <span className="flex h-5 items-center"><Skeleton index={i} width={112} height={16} radius={1} /></span>
                <span className="flex h-5 items-center"><Skeleton index={i} width={208} height={16} radius={1} className="max-w-full" /></span>
              </div>
              <div className="flex flex-col px-6 pt-4 pb-5 max-sm:px-0">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <Skeleton index={i} width={112} height={16} radius={1} />
                    <span className="ml-auto inline-flex h-ctl-sm items-center max-sm:w-full max-sm:justify-end">
                      <Skeleton index={i} width={144} height={24} radius={2} />
                    </span>
                  </div>
                  <Skeleton index={i} width="100%" height={240} radius={3} />
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="order-1 flex flex-col overflow-clip rounded-card border border-line bg-surface sm:order-3 max-sm:overflow-visible max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent">
          <div className="flex items-center justify-between gap-3 px-6 pt-5 max-sm:px-0 max-sm:pt-0">
            <span className="flex h-5 items-center gap-2">
              <Skeleton width={112} height={16} radius={1} />
              <Skeleton width={56} height={20} radius={2} />
            </span>
            <Skeleton width={72} height={16} radius={1} />
          </div>
          <div className="flex flex-col pt-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex min-h-14 items-center gap-3 border-t border-line px-6 py-3 max-sm:px-0">
                <span className="size-2 shrink-0 overflow-hidden rounded-full">
                  <Skeleton index={i} width={8} height={8} radius={0} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Skeleton index={i} width={128} height={16} radius={1} className="max-w-full" />
                  <Skeleton index={i} width={176} height={16} radius={1} className="max-w-full" />
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Skeleton index={i} width={64} height={16} radius={1} />
                  <Skeleton index={i} width={72} height={16} radius={1} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="order-2 flex flex-col overflow-clip rounded-card border border-line bg-surface sm:order-4 max-sm:overflow-visible max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent">
          <div className="flex items-center justify-between gap-3 px-6 pt-5 max-sm:px-0 max-sm:pt-0">
            <span className="flex h-5 items-center"><Skeleton width={160} height={16} radius={1} /></span>
            <Skeleton width={96} height={16} radius={1} />
          </div>
          <div className="@container flex flex-col gap-2 px-6 pt-4 pb-4 max-sm:px-0 max-sm:pt-2">
            <div className="flex flex-col">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="flex h-8 items-center gap-3 @2xl:gap-4">
                  <span className="w-10 shrink-0 @2xl:w-14"><Skeleton index={i} width="100%" height={16} radius={1} /></span>
                  <span className="min-w-0 flex-1"><Skeleton index={i} width="100%" height={20} radius={1} /></span>
                  <span className="w-14 shrink-0 @2xl:w-18"><Skeleton index={i} width="100%" height={16} radius={1} /></span>
                  <span className="hidden w-34 shrink-0 @2xl:block"><Skeleton index={i} width="100%" height={16} radius={1} /></span>
                </div>
              ))}
            </div>
            <div aria-hidden="true" className="flex items-center gap-3 @2xl:gap-4">
              <span className="w-10 shrink-0 @2xl:w-14" />
              <span className="min-w-0 flex-1"><Skeleton width="100%" height={16} radius={1} /></span>
              <span className="w-14 shrink-0 @2xl:w-18" />
              <span className="hidden w-34 shrink-0 @2xl:block" />
            </div>
          </div>
        </div>
      </div>

      <span className="sr-only">Memuat dashboard monitoring…</span>
    </div>
  )
}

// Kerangka grid chip gedung di bawah peta Ringkasan: kisi dan tinggi yang sama dengan chip aslinya (tanpa grid di ponsel),
// supaya baris panel di bawahnya tidak melompat saat data tiba (CLS)
export function CardListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="@container max-sm:hidden">
      <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        {Array.from({ length: count }, (_, i) => (
          <span key={i} className="block h-10 w-full overflow-hidden rounded-inset coarse:h-11">
            <Skeleton index={i} width="100%" height="100%" radius={0} />
          </span>
        ))}
      </div>
    </div>
  )
}
