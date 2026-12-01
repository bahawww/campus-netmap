// Kartu Tekanan infrastruktur di Ringkasan: Link backbone | Kapasitas port | Risiko SPOF.
import { useMemo, useState } from 'react'
import { buildGraph, spofRisks } from '../../analysis'
import { Badge, EmptyState, Skeleton, StatusBadge, TabPanel, Tabs, buttonCls } from '../../components/ui'
import { useDataStore } from '../../dataStore'
import { Card, Meter } from '../../formwork/ui'
import { useMetrics } from '../../metrics/client'
import { capacity } from '../../ports'
import { devicePath, onLinkClick } from '../../router'
import { cx } from '../../ui'

type InfraTab = 'link' | 'port' | 'spof'

// Menyatukan Link backbone, Kapasitas port, dan Risiko SPOF ke 1 wadah 5-kolom agar baris 7/5 seimbang tanpa sel yatim.
export function InfraPressureCard({ className }: { className?: string }) {
  const [tab, setTab] = useState<InfraTab>('link')
  const links = useMetrics((s) => s.links)
  const data = useDataStore((s) => s.data)

  const topLinks = useMemo(() => (links ?? []).filter((l) => l.backbone).slice(0, 4), [links])
  const cap = useMemo(() => (data ? capacity(data) : null), [data])
  const risks = useMemo(() => {
    if (!data) return null
    const devName = new Map(data.devices.features.map((f) => [f.properties.id, f.properties.name]))
    const linkById = new Map(data.links.map((l) => [l.id, l]))
    return spofRisks(buildGraph(data.devices, data.links), data.devices).map((r) => {
      let label = r.id
      if (r.kind === 'device') {
        label = devName.get(r.id) ?? r.id
      } else {
        const lk = linkById.get(r.id)
        if (lk) label = lk.label || `${devName.get(lk.a) ?? lk.a} ke ${devName.get(lk.b) ?? lk.b}`
      }
      return { ...r, label, isolated: r.impact.affected.length }
    })
  }, [data])
  const spofDevs = risks?.filter((x) => x.kind === 'device').length ?? 0

  return (
    <Card
      variant="plain"
      className={className}
      title="Tekanan infrastruktur"
      subtitle="Utilisasi backbone, kapasitas port, dan titik tunggal"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-caption text-(--color-muted)">
            {tab === 'link' ? 'Kapasitas 1 Gbps, mulai dari 0' : tab === 'port' ? 'Dihitung dari kabel di peta' : 'Dari graf kabel digital twin'}
          </span>
          <a href="/digital-twin" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'ghost', size: 'sm' })}>
            Buka peta
          </a>
        </div>
      }
    >
      <Tabs<InfraTab>
        value={tab}
        onChange={setTab}
        label="Kategori tekanan infrastruktur"
        idPrefix="overview-infra"
        items={[
          { id: 'link', label: 'Link' },
          {
            id: 'port',
            label: 'Port',
            badge: cap && cap.tight.length > 0 ? <Badge tone="warning" size="sm">{cap.tight.length}</Badge> : undefined,
          },
          {
            id: 'spof',
            label: 'SPOF',
            badge: risks && risks.length > 0 ? <Badge tone="warning" size="sm">{risks.length}</Badge> : undefined,
          },
        ]}
      />

      <TabPanel id="link" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col">
        {!links ? (
          <div role="status" aria-label="Memuat utilisasi link" className="flex flex-col gap-3 py-2">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
            <span className="sr-only">Memuat utilisasi link…</span>
          </div>
        ) : !topLinks.length ? (
          <EmptyState compact title="Belum ada link backbone" description="Tambahkan koneksi ke router core pada peta." />
        ) : (
          <ul className="flex flex-col gap-3.5 py-1">
            {topLinks.map((l) => (
              <li key={l.id} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-3 text-body">
                  <span className="min-w-0 truncate text-(--color-fg)">{l.name}</span>
                  <span className={cx('tabular-nums font-title', l.utilPct > 85 ? 'text-(--color-warning)' : 'text-(--color-fg)')}>
                    {l.utilPct}%
                  </span>
                </div>
                <Meter value={l.utilPct} tone={l.utilPct > 85 ? 'warning' : 'neutral'} label={`Utilisasi ${l.name}`} />
                <span className="text-caption text-(--color-muted)">{l.note}</span>
              </li>
            ))}
          </ul>
        )}
      </TabPanel>

      <TabPanel id="port" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col gap-3">
        {!cap ? (
          <div role="status" aria-label="Memuat kapasitas port" className="flex flex-col gap-2.5 py-2">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            <span className="sr-only">Memuat kapasitas port…</span>
          </div>
        ) : (
          <>
            {cap.tight.length > 0 ? (
              <ul className="flex flex-col divide-y divide-(--color-border)">
                {cap.tight.slice(0, 4).map(({ dev, use }) => (
                  <li key={dev.id} className="py-2 first:pt-0">
                    <a
                      href={devicePath(dev.id)}
                      onClick={(e) => onLinkClick(e)}
                      className="flex items-center justify-between gap-2.5 rounded-chip py-0.5 hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                    >
                      <span className="min-w-0 flex-1 truncate text-body text-(--color-fg)">{dev.name}</span>
                      <span className={cx('shrink-0 text-caption tabular-nums', use.over ? 'text-(--color-error)' : 'text-(--color-muted)')}>
                        {use.over ? `${use.used}/${use.total} lebih` : `sisa ${use.free}/${use.total}`}
                      </span>
                      <StatusBadge status={use.over ? 'down' : 'warning'} label={use.over ? 'Penuh' : 'Sempit'} compact />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-(--color-muted)">Semua switch masih memiliki lebih dari 2 port bebas.</p>
            )}

            {cap.buildings.length > 0 && (
              <div className="flex flex-col gap-1 border-t border-(--color-border) pt-2.5">
                <span className="text-caption text-(--color-muted)">Port bebas per gedung</span>
                <dl className="flex flex-col">
                  {cap.buildings.slice(0, 4).map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-3 py-1 text-body">
                      <dt className="min-w-0 truncate text-(--color-fg)">{b.name}</dt>
                      <dd className="tabular-nums text-(--color-muted)">{b.free}/{b.total}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {cap.missing.length > 0 && (
              <p className="border-t border-(--color-border) pt-2.5 text-caption text-(--color-muted)">
                Belum diisi kapasitas port: {cap.missing.slice(0, 3).map((p) => p.name).join(', ')}
                {cap.missing.length > 3 ? ` (+${cap.missing.length - 3} lainnya)` : ''}
              </p>
            )}
          </>
        )}
      </TabPanel>

      <TabPanel id="spof" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col gap-3">
        {!risks ? (
          <div role="status" aria-label="Memuat analisis SPOF" className="flex flex-col gap-2.5 py-2">
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-10 w-full" />
            <span className="sr-only">Memuat analisis SPOF…</span>
          </div>
        ) : !risks.length ? (
          <EmptyState
            compact
            title="Tidak ada titik tunggal"
            description="Semua perangkat dan jalur memiliki redundansi pada graf kabel saat ini."
          />
        ) : (
          <>
            <div className="flex items-baseline gap-2.5">
              <span className="text-value font-figure tabular-nums text-(--color-warning)">{risks.length}</span>
              <span className="text-body text-(--color-muted)">
                {spofDevs} perangkat, {risks.length - spofDevs} kabel tanpa jalur cadangan
              </span>
            </div>
            <ul className="flex flex-col divide-y divide-(--color-border)">
              {risks.slice(0, 4).map((r) => (
                <li key={`${r.kind}-${r.id}`} className="flex items-center justify-between gap-2.5 py-2 text-body">
                  {r.kind === 'device' ? (
                    <a href={devicePath(r.id)} onClick={(e) => onLinkClick(e)} className="min-w-0 truncate text-(--color-fg) hover:underline">
                      {r.label}
                    </a>
                  ) : (
                    <span className="min-w-0 truncate text-(--color-fg)">{r.label}</span>
                  )}
                  <Badge tone="warning" size="sm">{r.isolated} terisolasi</Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </TabPanel>
    </Card>
  )
}
