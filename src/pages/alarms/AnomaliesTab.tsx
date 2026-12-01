// Tab Anomali halaman Alarm: riwayat anomali metrik.
import { useMemo } from 'react'
import { refreshMetrics, useMetrics, useMetricsGet } from '../../metrics/client'
import type { AnomalyHistory, AnomalyRecord } from '../../metrics/types'
import { devicePath, onLinkClick } from '../../router'
import { Card } from '../../formwork/ui'
import { cx } from '../../components/ui/cx'
import { Badge, DataTable, EmptyState, ErrorState, StatusBadge, TableSkeleton, buttonCls, type DataColumn } from '../../components/ui'

export function AnomaliesTab() {
  const history = useMetricsGet<AnomalyHistory>('anomalies/history')
  const metricsError = useMetrics((s) => s.error)
  const items = useMemo(() => history?.items ?? [], [history?.items])
  const active = useMemo(() => items.filter((a) => a.state === 'aktif'), [items])

  const columns: DataColumn<AnomalyRecord>[] = [
    {
      key: 'device',
      header: 'Perangkat',
      cell: (a) => (
        <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="font-title text-(--color-fg) hover:underline">
          {a.deviceName}
        </a>
      ),
    },
    { key: 'title', header: 'Jenis anomali', cell: (a) => a.title },
    {
      key: 'sev',
      header: 'Keparahan',
      cell: (a) => (
        <StatusBadge
          status={a.severity === 'critical' ? 'down' : 'warning'}
          label={a.severity === 'critical' ? 'Kritis' : 'Peringatan'}
          compact
        />
      ),
    },
    {
      key: 'score',
      header: 'Skor',
      numeric: true,
      cell: (a) => (
        <span className={a.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)'}>
          {a.score.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'dur',
      header: 'Durasi',
      numeric: true,
      cell: (a) => `${a.durationMin} mnt`,
    },
    {
      key: 'state',
      header: 'Status',
      cell: (a) =>
        a.state === 'aktif'
          ? <Badge tone="error" size="sm">Aktif</Badge>
          : a.state === 'ditangani'
            ? <Badge tone="accent" size="sm">Ditangani</Badge>
            : <Badge tone="neutral" size="sm">Ditutup</Badge>,
    },
  ]

  return (
    <Card variant="plain"
      title="Anomali AI terkait"
      subtitle="Deteksi anomali model isolation forest di atas ambang skor 0.80"
      meta={
        <a href="/anomali" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
          Buka halaman Anomali
        </a>
      }
    >
      {metricsError && !history ? (
        <ErrorState
          title="Gagal memuat data anomali"
          description={metricsError}
          retryLabel="Coba lagi"
          onRetry={() => void refreshMetrics()}
        />
      ) : !history ? (
        <TableSkeleton rows={4} cols={6} label="Memuat data anomali AI…" />
      ) : (
        <DataTable
          caption="Tabel anomali AI"
          columns={columns}
          rows={active.length ? active : items.slice(0, 10)}
          rowKey={(a) => a.id}
          empty={
            <EmptyState
              compact
              title="Tidak ada anomali AI"
              description="Belum ada perangkat yang melampaui ambang skor anomali 0.80."
            />
          }
          mobileCard={(a) => (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="block truncate text-body font-title text-(--color-fg) hover:underline">
                  {a.deviceName}
                </a>
                <p className="truncate text-caption text-(--color-muted)">{a.title}</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <StatusBadge
                    status={a.severity === 'critical' ? 'down' : 'warning'}
                    label={a.severity === 'critical' ? 'Kritis' : 'Peringatan'}
                    compact
                  />
                  <Badge tone="neutral" size="sm">{a.durationMin} mnt</Badge>
                </div>
              </div>
              <span className={cx('text-body font-figure font-mono tabular-nums', a.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)')}>
                {a.score.toFixed(2)}
              </span>
            </div>
          )}
        />
      )}
    </Card>
  )
}
