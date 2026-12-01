// Tabel Perangkat bermasalah di Ringkasan.
import { useMemo } from 'react'
import { ChevronRight } from '../../icons'
import { useAlarms } from '../../alarms'
import DeviceIcon from '../../components/DeviceIcon'
import { DataTable, EmptyState, StatusBadge, TableSkeleton, buttonCls, type DataColumn, type DeviceStatusTone } from '../../components/ui'
import { useDataStore } from '../../dataStore'
import { Card } from '../../formwork/ui'
import { countStatus, effStatus, useLiveDevices, type St } from '../../live'
import { useMetrics } from '../../metrics/client'
import { portUsage } from '../../ports'
import { devicePath, onLinkClick } from '../../router'
const ms = (v: number | null | undefined) => (v === null ? 'timeout' : v === undefined ? '-' : `${v} ms`)

interface AttentionRow {
  id: string
  name: string
  ip: string
  type: string
  location: string
  st: St
  statusTone: DeviceStatusTone
  latencyMs: number | null | undefined
  score: number | null
  reason: string
}

export function AttentionDevices({ className }: { className?: string }) {
  const data = useDataStore((s) => s.data)
  const live = useLiveDevices()
  const metrics = useMetrics((s) => s.devices)
  const maint = useAlarms((s) => s.maint)

  const where = useMemo(() => {
    const m = new Map<string, string>()
    for (const b of data?.buildings ?? []) for (const f of b.floors) m.set(`${b.id}:${f.level}`, `${b.name.trim()} ${f.name.trim()}`)
    return m
  }, [data])

  const { rows, totalDevices, monitoredDevices } = useMemo(() => {
    if (!data) return { rows: [] as AttentionRow[], totalDevices: 0, monitoredDevices: 0 }
    const byId = new Map((metrics ?? []).map((m) => [m.id, m]))
    const maintSet = new Set(maint)
    const devs = data.devices.features.map((f) => f.properties)
    const c = countStatus(devs, live)
    const list: AttentionRow[] = []

    for (const p of devs) {
      const st = effStatus(p, live)
      const m = byId.get(p.id)
      const u = portUsage(p, data.links)
      const inMaint = maintSet.has(p.id)
      const score = m?.score ?? null
      const highScore = score !== null && score >= 0.8
      const isProblem = st === 'down' || highScore || u.over

      if (!isProblem) continue

      const statusTone: DeviceStatusTone = inMaint
        ? 'maintenance'
        : st === 'down'
          ? 'down'
          : 'warning'

      const reasons: string[] = []
      if (st === 'down') reasons.push('Tidak merespons ping')
      if (highScore) reasons.push(`Anomali AI ${score.toFixed(2)}`)
      if (u.over) reasons.push(`Port ${u.used}/${u.total}`)

      list.push({
        id: p.id,
        name: p.name,
        ip: p.ip,
        type: p.type,
        location: where.get(`${p.building}:${p.level}`) ?? '-',
        st,
        statusTone,
        latencyMs: st === 'down' ? null : (m?.latencyMs ?? undefined),
        score,
        reason: reasons.join(', '),
      })
    }

    list.sort((a, b) => {
      const aDown = a.st === 'down' ? 0 : 1
      const bDown = b.st === 'down' ? 0 : 1
      if (aDown !== bDown) return aDown - bDown
      const aScore = a.score ?? -1
      const bScore = b.score ?? -1
      if (aScore !== bScore) return bScore - aScore
      return a.name.localeCompare(b.name)
    })

    return { rows: list, totalDevices: c.total, monitoredDevices: c.monitored }
  }, [data, live, metrics, maint, where])

  const shown = rows.slice(0, 8)
  const columns: DataColumn<AttentionRow>[] = [
    {
      key: 'name',
      header: 'Hostname',
      cell: (d) => (
        <span className="flex min-w-0 items-center gap-2">
          <DeviceIcon type={d.type} />
          <a
            href={devicePath(d.id)}
            onClick={(e) => onLinkClick(e)}
            className="truncate font-title text-(--color-fg) hover:text-(--color-accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
          >
            {d.name}
          </a>
        </span>
      ),
    },
    { key: 'location', header: 'Lokasi', muted: true, cell: (d) => d.location },
    { key: 'ip', header: 'IP', mono: true, muted: true, cell: (d) => d.ip || 'tanpa IP' },
    { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.statusTone} compact /> },
    { key: 'reason', header: 'Indikasi', muted: true, cell: (d) => d.reason },
    {
      key: 'latency',
      header: 'Latensi',
      numeric: true,
      cell: (d) => <span className={d.st === 'down' ? 'text-(--color-error)' : undefined}>{ms(d.latencyMs)}</span>,
    },
    {
      key: 'action',
      header: <span className="sr-only">Aksi</span>,
      align: 'right',
      cell: (d) => (
        <a
          href={devicePath(d.id)}
          onClick={(e) => onLinkClick(e)}
          className={buttonCls({ variant: 'secondary', size: 'sm' })}
          aria-label={`Detail ${d.name}`}
        >
          Detail
        </a>
      ),
    },
  ]

  return (
    <Card
      variant="plain"
      className={className}
      title="Perangkat bermasalah"
      subtitle="Hanya menampilkan perangkat mati, beranomali AI, atau kelebihan port"
      meta={
        <div className="flex items-center gap-2">
          {data && <span className="tabular-nums text-caption text-(--color-muted)">{rows.length} dari {totalDevices}</span>}
          <a href="/perangkat" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
            Semua perangkat
            <ChevronRight aria-hidden="true" className="size-3.5" />
          </a>
        </div>
      }
      footer={
        rows.length > shown.length ? (
          <>
            <span className="tabular-nums">Menampilkan {shown.length} teratas dari {rows.length} perangkat bermasalah</span>
            <a href="/perangkat?status=down" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'ghost', size: 'sm' })}>
              Buka semua di Perangkat
            </a>
          </>
        ) : undefined
      }
    >
      {!data ? (
        <TableSkeleton rows={3} cols={5} label="Memuat daftar perangkat bermasalah" />
      ) : !rows.length ? (
        <EmptyState
          compact
          title="Semua perangkat beroperasi normal"
          description={
            monitoredDevices > 0
              ? `Seluruh ${monitoredDevices} perangkat terpantau merespons normal dan tidak ada anomali AI di atas ambang.`
              : `Tercatat ${totalDevices} perangkat di peta tanpa indikasi gangguan aktif.`
          }
          action={
            <a href="/perangkat" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
              Buka inventaris lengkap ({totalDevices})
            </a>
          }
        />
      ) : (
        <DataTable
          caption="Daftar perangkat bermasalah"
          density="default"
          minWidth="min-w-[700px]"
          columns={columns}
          rows={shown}
          rowKey={(d) => d.id}
          mobileCard={(d) => (
            <div className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <DeviceIcon type={d.type} />
                  <a
                    href={devicePath(d.id)}
                    onClick={(e) => onLinkClick(e)}
                    className="truncate text-body font-title text-(--color-fg) hover:underline"
                  >
                    {d.name}
                  </a>
                </div>
                <StatusBadge status={d.statusTone} compact />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-(--color-muted)">
                <span className="truncate">{d.location}</span>
                <span className="font-mono">{d.ip || 'tanpa IP'}</span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-(--color-border) pt-2">
                <span className="min-w-0 truncate text-caption text-(--color-fg)">{d.reason}</span>
                <a
                  href={devicePath(d.id)}
                  onClick={(e) => onLinkClick(e)}
                  className={buttonCls({ variant: 'secondary', size: 'sm' })}
                  aria-label={`Detail ${d.name}`}
                >
                  Detail
                </a>
              </div>
            </div>
          )}
        />
      )}
    </Card>
  )
}
