// Halaman /pemantauan: telemetri ping/RTT 24 jam, perangkat yang perlu perhatian, ketersediaan per gedung per jam,
// trafik dan tekanan infrastruktur, pola topologi, dan integrasi LibreNMS.
// Tata letak mengikuti mockup hi-fi Pemantauan (token B): bilah filter, pita KPI 5 angka, grafik + daftar, garis waktu gedung.
import { useMedia } from '../shell/phone'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Building2, Download, ExternalLink, Plus, RefreshCw } from '../icons'
import { retryData, useDataStore, type Data } from '../dataStore'
import { buildGraph, impactOf } from '../analysis'
import { canEdit, useMe } from '../collab'
import { floorShape, type Pt } from '../geo'
import { interiorPoint } from './DeviceForm'
import {
  SOURCE_NAME,
  authed,
  countStatus,
  effStatus,
  fmtAgo,
  librenms as fetchLnms,
  useLive,
  useLiveDevices,
  type HourPoint,
  type Lnms,
  type Nms,
} from '../live'
import { useMetrics } from '../metrics/client'
import { exportXlsx } from '../report'
import Shell from '../shell/Shell'
import { navigate, useQueryState } from '../router'
import { useKept } from '../menuMemory'
import { KIND_NAME, classifyTopology, patternHealth, type Health, type Pattern } from '../topology/classify'
import type { DeviceProps, DeviceType } from '../types'
import { floorName } from '../dataUtil'
import { AreaChart } from '../formwork/AreaChart'
import { Sparkline } from '../formwork/Sparkline'
import { PageHeader } from '../components/PageHeader'
import { SubSwitch } from '../shell/BottomNav'
import { RangeControl, TrafficSection } from './NetworkPressure'
import { MonitoringSkeleton } from '../components/Skeletons'
import { ErrorState } from '../components/ErrorState'
import { DataState } from '../components/DataState'
import { toast } from '../toast'
import { StatusText, type Tone } from '../components/Panel'
import { Notice } from '../components/Notice'
import { num, pct, time, unit, THIN_SP, NONE } from '../format'
import { flatNote, hhmm } from '../availNote'
import { Ticker } from '../components/Row'
import { ChartSlot, DashCard, GroupList, GroupRow, lastNms, loadNms, useSettled } from './dashUi'
import { STATE_LABEL, type BState } from '../overview'
import { CAMPUS, STATUS_LABEL } from '../labels'
import { useOverview } from '../overviewHooks'
import { EmptyFigure } from '../components/EmptyFigure'
import { cn } from '../ui/cn'
import { Badge, Button, EmptyState, Selector, Skeleton, StatusDot, Table, Text } from '../ui'
import { AttentionList, AttentionRow, AvailabilityTimeline, CardLink, DisconnectedMark, KpiBand, TimelineLegend, type BandKpi, type KpiTone, type TimelineRow } from './monitoringUi'
import { buildingCells, sumHours } from './monitoringData'

const PATTERNS_SHOWN = 8 // pola bermasalah lebih dulu; pola normal sisanya di balik "Tampilkan semua"
const ATTENTION_SHOWN = 5 // terburuk dulu; sisanya di Perangkat
const ALL = 'semua'

const TIER: Record<DeviceType, number> = { router: 0, switch: 1, server: 1, ap: 2, ups: 1, patch: 2 }

const TONE_DOT: Record<Tone, 'success' | 'warning' | 'error' | 'neutral'> = { up: 'success', warning: 'warning', down: 'error', unknown: 'neutral', neutral: 'neutral' }
const HEALTH_TONE: Record<Health, { tone: Tone; label: string }> = {
  // Kata status kanonis; nuansa (cabang terputus, sebagian mati) ada di h.detail / baris meta
  ok: { tone: 'up', label: STATUS_LABEL.up },
  degraded: { tone: 'warning', label: STATUS_LABEL.warning },
  split: { tone: 'down', label: STATUS_LABEL.down },
  down: { tone: 'down', label: STATUS_LABEL.down },
  unknown: { tone: 'unknown', label: STATUS_LABEL.unknown },
}

// Status gedung = model yang sama dengan Ringkasan (overview.buildingStatuses): satu kata per gedung di kedua halaman
const BLD_TONE: Record<BState, KpiTone> = { down: 'error', warn: 'warning', up: 'neutral', unknown: 'neutral', empty: 'neutral' }

const SEV_TONE: Record<string, Tone> = { critical: 'down', warning: 'warning', ok: 'up' }
const SEV_LABEL: Record<string, string> = { critical: 'Kritis', warning: 'Peringatan', ok: 'Normal' }

const SEV_RANK = (s: string) => {
  const i = ['critical', 'warning', 'ok'].indexOf(s)
  return i < 0 ? 3 : i
}

const pctOf = (v: number | null | undefined) =>
  v === null || v === undefined ? NONE : pct(v * 100, v >= 0.9995 ? 0 : 1)
// Angka KPI tanpa tanda persen (satuan ditulis terpisah, lebih kecil): 2 desimal di bawah 100%
const pctNum = (v: number | null | undefined) =>
  v === null || v === undefined ? NONE : v >= 0.99995 ? num(100) : num(Math.floor(v * 10000) / 100, 2)

const ms = (v: number | null | undefined) =>
  v === null || v === undefined ? NONE : unit(v < 10 ? v : Math.round(v), 'ms', v < 10 ? 1 : 0)
const msNum = (v: number | null | undefined) => (v === null || v === undefined ? NONE : num(v < 10 ? v : Math.round(v), v < 10 ? 1 : 0))

// Gbps dari /api/twin/throughput: di bawah 1 Gbps tampil dalam Mbps
const rate = (gbps: number): { value: string; unit: string } =>
  gbps < 1 ? { value: num(Math.round(gbps * 1000)), unit: 'Mbps' } : { value: num(gbps, gbps < 10 ? 2 : 1), unit: 'Gbps' }

const availOf = (h: readonly HourPoint[]) => {
  const t = h.reduce((s, x) => ({ n: s.n + x.n, up: s.up + x.up }), { n: 0, up: 0 })
  return t.n ? t.up / t.n : null
}

const RANGE_TEXT = { '1h': '1 jam terakhir', '24h': '24 jam terakhir', '7d': '7 hari terakhir' } as const
const RANGE_SHORT = { '1h': '1 jam', '24h': '24 jam', '7d': '7 hari' } as const

interface VendorNotOnMap {
  device: string
  localPort: string
  remotePort?: string
  remote: string
  remoteDevice: string | null
  remoteIp?: string | null
  protocol: string
}
interface VendorTopology {
  enabled?: boolean
  at: number | null
  confirmed: { a: string; b: string }[]
  missingInNetwork: { a: string; b: string }[]
  notOnMap: VendorNotOnMap[]
}

// Jawaban terakhir selama sesi: kunjungan ulang langsung berisi lalu disegarkan. Impor yang sudah dilakukan (temuan -> id
// perangkat) ikut disimpan, supaya temuan lama tidak menawarkan "Impor perangkat" lagi dan membuat perangkat ganda.
type TopoStatus = 'loading' | 'off' | 'error' | 'ready'
const last: { lnms: Lnms | null; topo: VendorTopology | null; topoStatus: TopoStatus; imported: Record<string, string> } = { lnms: null, topo: null, topoStatus: 'loading', imported: {} }

function Monitoring({ data }: { data: Data }) {
  const live = useLiveDevices()
  const source = useLive((s) => s.source)
  const stale = useLive((s) => s.stale)
  const seen = useLive((s) => s.seen)
  const liveAt = useLive((s) => s.at)
  const metricDevs = useMetrics((s) => s.devices)
  const metricsSource = useMetrics((s) => s.summary?.source)
  const latencyTarget = useMetrics((s) => s.summary?.latencyTarget)
  const range = useMetrics((s) => s.range)
  const tput = useMetrics((s) => s.throughput[range])
  const editor = canEdit(useMe((s) => s.role))

  const [stats, setStats] = useState<Nms | null>(lastNms)
  const [lnms, setLnms] = useState<Lnms | null>(last.lnms)
  const [vTopo, setVTopo] = useState<VendorTopology | null>(last.topo)
  const [vTopoStatus, setVTopoStatus] = useState<TopoStatus>(last.topoStatus)
  const [addedLinks, setAddedLinks] = useState<Record<string, boolean>>({})
  const [importedDevs, setImportedDevs] = useState(last.imported)
  const [nmsErr, setNmsErr] = useState(false)
  const [lnmsErr, setLnmsErr] = useState(false)
  const [busy, setBusy] = useState(false)
  const [allPatterns, setAllPatterns] = useKept('pemantauan.pola', false)
  const settled = useSettled()
  const ov = useOverview()

  const bIds = useMemo(() => [ALL, ...data.buildings.map((b) => b.id)], [data.buildings])
  const [bld, setBld] = useQueryState<string>('gedung', ALL, bIds)

  const loadTelemetry = useCallback(() => {
    let active = true
    const putTopo = (status: TopoStatus, topo: VendorTopology | null) => {
      last.topo = topo
      last.topoStatus = status
      if (active) { setVTopo(topo); setVTopoStatus(status) }
    }
    loadNms().then(
      (s) => { if (active) { setStats(s); setNmsErr(false) } },
      () => { if (active) setNmsErr(true) },
    )
    fetchLnms().then(
      (x) => { last.lnms = x; if (active) { setLnms(x); setLnmsErr(false) } },
      () => { if (active) setLnmsErr(true) },
    )
    fetch('/api/vendors/topology')
      .then(authed)
      .then(async (r) => {
        if (!r.ok) return putTopo('error', null)
        const j = (await r.json()) as VendorTopology
        if (j?.enabled === false) return putTopo('off', null)
        putTopo('ready', {
          at: j.at ?? null,
          confirmed: Array.isArray(j.confirmed) ? j.confirmed : [],
          missingInNetwork: Array.isArray(j.missingInNetwork) ? j.missingInNetwork : [],
          notOnMap: Array.isArray(j.notOnMap) ? j.notOnMap : [],
        })
      })
      .catch(() => putTopo('error', null))
    return () => { active = false }
  }, [])

  useEffect(() => {
    let cleanup = loadTelemetry()
    const timer = setInterval(() => {
      if (document.hidden) return
      cleanup()
      cleanup = loadTelemetry()
    }, 30_000)
    return () => {
      cleanup()
      clearInterval(timer)
    }
  }, [loadTelemetry])

  const { devices: devFc, links } = data
  const devs = useMemo(() => devFc.features.map((f) => f.properties), [devFc])
  const scoped = useMemo(() => (bld === ALL ? devs : devs.filter((d) => d.building === bld)), [devs, bld])
  const scopedIds = useMemo(() => new Set(scoped.map((d) => d.id)), [scoped])
  const stOf = useCallback((d: DeviceProps) => effStatus(d, live), [live])
  const bName = (id: string) => data.buildings.find((b) => b.id === id)?.name ?? id
  const placeOf = (d: DeviceProps) => {
    const b = data.buildings.find((x) => x.id === d.building)
    return [b?.name ?? '?', floorName(b, d.level), d.room].filter(Boolean) as string[]
  }
  const openMap = (d: DeviceProps) => navigate(`/digital-twin?node=${encodeURIComponent(d.id)}`)

  const graph = useMemo(() => buildGraph(devFc, links), [devFc, links])
  const { counts, impactEach, downDevices } = useMemo(() => {
    const c = countStatus(scoped, live)
    const downList = scoped.filter((d) => effStatus(d, live) === 'down')
    const each = new Map(downList.map((d) => [d.id, impactOf(graph, devFc, [d.id]).affected.length]))
    const sorted = [...downList].sort(
      (a, b) => (live[a.id]?.since ?? 0) - (live[b.id]?.since ?? 0) || (each.get(b.id) ?? 0) - (each.get(a.id) ?? 0),
    )
    return { counts: c, impactEach: each, downDevices: sorted }
  }, [scoped, live, graph, devFc])

  // Deret per jam: total kampus dari server, atau jumlah deret perangkat gedung terpilih (jendela 1h mengambil 2 titik terakhir)
  const baseHours = useMemo(
    () => (!stats ? [] : bld === ALL ? stats.hours : sumHours(stats, scoped.map((d) => d.id), stats.hours)),
    [stats, bld, scoped],
  )
  const hours = useMemo(
    () => (range === '1h' ? baseHours.slice(-2) : baseHours),
    [baseHours, range],
  )
  const hourWindowLabel = range === '1h' ? '1 jam' : '24 jam'
  const rtts = hours.filter((h) => h.avg !== null && h.n > 0)
  const rttN = rtts.reduce((s, h) => s + h.n, 0)
  const avgRtt = rttN ? rtts.reduce((s, h) => s + h.avg! * h.n, 0) / rttN : null
  const avail24 = availOf(hours)

  const availSeries = useMemo(
    () => hours.map((h) => (h.n ? Math.round((h.up / h.n) * 1000) / 10 : null)),
    [hours],
  )
  const rttSeries = useMemo(() => hours.map((h) => h.avg), [hours])
  const hourLabels = useMemo(() => hours.map((h) => hhmm(h.t)), [hours])
  const flat = useMemo(() => flatNote(hours), [hours])

  const worst = hours.reduce<HourPoint | null>((a, h) => (h.n && (!a || h.up / h.n < a.up / a.n) ? h : a), null)
  const peakRtt = hours.reduce<HourPoint | null>((a, h) => (h.avg !== null && (!a || h.avg > a.avg!) ? h : a), null)

  // Penanda insiden di grafik: perangkat pertama yang masih mati, bila mulai matinya dalam jendela 24 jam
  const incident = useMemo(() => {
    const first = downDevices.find((d) => live[d.id]?.since)
    const since = first ? live[first.id]!.since : undefined
    if (!first || since === undefined || !hours.length || since < hours[0].t) return undefined
    let idx = -1
    hours.forEach((h, i) => { if (h.t <= since) idx = i })
    return idx < 0 ? undefined : { index: idx, label: `${first.name} mati, ${hhmm(since)}` }
  }, [downDevices, live, hours])

  // Paket hilang: rata-rata lossPct metrik perangkat (dalam cakupan gedung), plus perangkat terburuk
  const loss = useMemo(() => {
    const rows = (metricDevs ?? []).filter((m) => scopedIds.has(m.id) && typeof m.lossPct === 'number')
    if (!rows.length) return null
    const avg = rows.reduce((s, m) => s + m.lossPct!, 0) / rows.length
    const top = rows.reduce((a, m) => (m.lossPct! > a.lossPct! ? m : a))
    return { avg, top, n: rows.length }
  }, [metricDevs, scopedIds])

  const perBuilding = useMemo(
    () => (ov?.buildings ?? []).filter((b) => b.total && (bld === ALL || b.id === bld)),
    [ov, bld],
  )

  const timeline = useMemo<TimelineRow[]>(() => {
    if (!stats) return []
    return perBuilding.map((b) => {
      const ids = devs.filter((d) => d.building === b.id).map((d) => d.id)
      const a = availOf(sumHours(stats, ids, stats.hours))
      return {
        id: b.id,
        name: b.name,
        href: `/digital-twin?b=${encodeURIComponent(b.id)}`,
        cells: buildingCells(stats, ids, stats.hours),
        avail: a === null ? NONE : pct(a >= 0.99995 ? 100 : Math.floor(a * 10000) / 100, a >= 0.99995 ? 0 : 2),
        state: b.state === 'up' ? '' : b.state === 'down' ? `${num(b.down)} mati` : b.state === 'warn' ? `${num(b.issues)} peringatan` : STATE_LABEL[b.state],
        tone: BLD_TONE[b.state],
      }
    })
  }, [stats, perBuilding, devs])
  const timelineTicks = useMemo(
    () => (stats?.hours ?? []).flatMap((h, i, arr) => (i % 4 === 0 || i === arr.length - 1 ? [{ at: i, label: hhmm(h.t) }] : [])).filter((t, i, arr) => !(i === arr.length - 2 && arr[arr.length - 1].at - t.at < 3)),
    [stats?.hours],
  )

  // Perlu perhatian: model yang sama dengan Ringkasan (mati > anomali > latensi tinggi), dalam cakupan gedung
  const attention = useMemo(() => (ov?.attention ?? []).filter((a) => scopedIds.has(a.id)), [ov, scopedIds])
  const devById = useMemo(() => new Map(devs.map((d) => [d.id, d])), [devs])
  const metricById = useMemo(() => new Map((metricDevs ?? []).map((m) => [m.id, m])), [metricDevs])
  const disconnected = downDevices.reduce((s, d) => s + (impactEach.get(d.id) ?? 0), 0)
  const warnCount = attention.filter((a) => a.level !== 'down').length

  const scopedLinks = useMemo(
    () => (bld === ALL ? links : links.filter((l) => scopedIds.has(l.a) && scopedIds.has(l.b))),
    [bld, links, scopedIds],
  )
  const cls = useMemo(
    () => classifyTopology(scoped.map((d) => ({ id: d.id, name: d.name, tier: TIER[d.type] })), scopedLinks.map((l) => ({ id: l.id, a: l.a, b: l.b }))),
    [scoped, scopedLinks],
  )
  const nameOf = (id: string) => devs.find((d) => d.id === id)?.name ?? id
  const patterns = useMemo(
    () =>
      cls.patterns
        .map((p) => ({ p, h: patternHealth(p, scopedLinks, (id) => { const d = devs.find((x) => x.id === id); return d ? stOf(d) : 'none' }) }))
        .sort((a, b) => ['down', 'split', 'degraded', 'unknown', 'ok'].indexOf(a.h.health) - ['down', 'split', 'degraded', 'unknown', 'ok'].indexOf(b.h.health)),
    [cls.patterns, scopedLinks, devs, stOf],
  )
  const shownPatterns = allPatterns ? patterns : patterns.slice(0, PATTERNS_SHOWN)
  const describe = (p: Pattern) =>
    p.kind === 'star'
      ? `hub ${nameOf(p.hub!)}, ${p.members.length - 1} cabang`
      : `${p.members.length} perangkat: ${p.members.slice(0, 4).map(nameOf).join(', ')}${p.members.length > 4 ? ', …' : ''}`

  const L = lnms?.enabled ? lnms : null
  const lAlerts = useMemo(
    () => (L ? [...L.alerts].sort((a, b) => SEV_RANK(a.severity) - SEV_RANK(b.severity) || b.timestamp.localeCompare(a.timestamp)) : []),
    [L],
  )
  const lMatched = L ? Object.keys(L.devices).length : 0

  const narrow = useMedia('(width < 40rem)')
  const runExport = () => {
    setBusy(true)
    exportXlsx(data, live)
      .then(() => toast.success('Laporan Excel berhasil diunduh.'))
      .catch(() => toast.error('Gagal mengekspor laporan Excel.'))
      .finally(() => setBusy(false))
  }

  const staleMsg = L?.error
    ? `Gagal mengambil data LibreNMS: ${L.error}`
    : stale
      ? `${source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}${seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status live tidak diketahui; yang tampil adalah status manual.`
      : lnmsErr
        ? 'Gagal memuat data LibreNMS dari server; yang tampil bisa sudah lama.'
        : L?.stale
          ? 'Data LibreNMS sudah lama (server gagal menyegarkan).'
          : nmsErr && stats
            ? 'Gagal memuat statistik per jam dari server; yang tampil bisa sudah lama.'
            : null

  // Ping gagal per jam (persen): deret "paket hilang" untuk grafik bertumpuk, sparkline, dan KPI live
  const lossSeries = useMemo(() => hours.map((h) => (h.n ? Math.round(((h.n - h.up) / h.n) * 1000) / 10 : null)), [hours])
  const liveLoss = useMemo(() => {
    const n = hours.reduce((s, h) => s + h.n, 0)
    if (!n) return null
    const fail = hours.reduce((s, h) => s + Math.max(0, h.n - h.up), 0)
    const peak = hours.reduce<{ val: number; t: number } | null>((best, h) => {
      if (!h.n) return best
      const p = ((h.n - h.up) / h.n) * 100
      return !best || p > best.val ? { val: p, t: h.t } : best
    }, null)
    return { pct: (fail / n) * 100, fail, n, peak }
  }, [hours])
  const useLiveLoss = metricsSource !== 'dummy' && liveLoss !== null
  // Perangkat merespons per jam (dalam cakupan gedung): tren KPI "Perangkat terpantau"
  const respSeries = useMemo(() => {
    if (!stats) return []
    return hours.map((h) => scoped.reduce((n, d) => {
      const p = stats.devices[d.id]?.series.find((x) => x.t === h.t)
      return n + (p && p.n && p.up > 0 ? 1 : 0)
    }, 0))
  }, [stats, hours, scoped])

  const lastIn = tput?.inbound.length ? tput.inbound[tput.inbound.length - 1] : undefined
  const up = lastIn === undefined ? null : rate(lastIn)
  const kpis: BandKpi[] = [
    {
      id: 'avail',
      label: `Ketersediaan ${hourWindowLabel}`,
      short: 'Ketersediaan',
      value: stats ? pctNum(avail24) : NONE,
      unit: stats && avail24 !== null ? '%' : undefined,
      spark: availSeries.filter((v): v is number => v !== null),
      sparkLabel: 'Tren ketersediaan per jam',
      note: worst && worst.up < worst.n ? `Terendah ${pctOf(worst.up / worst.n)} pukul ${hhmm(worst.t)}` : stats ? 'Tanpa jam bermasalah' : 'Memuat…',
      shortNote: worst && worst.up < worst.n ? `Terendah ${pctOf(worst.up / worst.n)}` : undefined,
      tone: worst && worst.up < worst.n ? 'warning' : stats ? 'success' : undefined,
    },
    {
      id: 'rtt',
      label: 'Latensi rata-rata',
      value: stats ? msNum(avgRtt) : NONE,
      unit: stats && avgRtt !== null ? 'ms' : undefined,
      spark: rttSeries.filter((v): v is number => v !== null),
      sparkLabel: 'Tren latensi per jam',
      note: peakRtt ? `Puncak ${ms(peakRtt.avg)} pukul ${hhmm(peakRtt.t)}` : stats ? 'Belum ada sampel RTT' : 'Memuat…',
      shortNote: peakRtt ? `Puncak ${ms(peakRtt.avg)}` : undefined,
    },
    {
      id: 'loss',
      label: 'Paket hilang',
      value: useLiveLoss ? num(liveLoss.pct, 1) : loss ? num(loss.avg, 1) : NONE,
      unit: useLiveLoss || loss ? '%' : undefined,
      spark: lossSeries.filter((v): v is number => v !== null),
      sparkLabel: 'Tren ping gagal per jam',
      note: useLiveLoss
        ? (liveLoss.peak && liveLoss.peak.val > 0
            ? `Puncak ${pct(liveLoss.peak.val, 1)} pukul ${hhmm(liveLoss.peak.t)} (${num(liveLoss.fail)}/${num(liveLoss.n)} gagal)`
            : `Dari ${num(liveLoss.n)} sampel ping ${hourWindowLabel}`)
        : loss
          ? (loss.top.lossPct! > 0 ? `Tertinggi ${pct(loss.top.lossPct!, 1)} di ${loss.top.name}` : `Rata-rata ${num(loss.n)} perangkat`)
          : 'Belum ada data metrik',
      shortNote: useLiveLoss
        ? (liveLoss.peak && liveLoss.peak.val > 0 ? `Puncak ${pct(liveLoss.peak.val, 1)}` : 'Tanpa gagal')
        : loss && loss.top.lossPct! > 0 ? `Tertinggi ${pct(loss.top.lossPct!, 1)}` : undefined,
      tone: useLiveLoss ? (liveLoss.pct > 0 ? 'warning' : undefined) : loss && loss.top.lossPct! > 0 ? 'warning' : undefined,
    },
    {
      id: 'uplink',
      label: 'Trafik router core',
      short: 'Trafik core',
      value: up?.value ?? NONE,
      unit: up?.unit,
      spark: tput?.inbound,
      sparkLabel: 'Tren trafik unduh router core',
      note: tput ? `Puncak ${num(tput.peak.value, 1)}${THIN_SP}Gbps ${range === '7d' ? `hari ${tput.peak.at}` : `pukul ${tput.peak.at.replace(':', '.')}`}` : undefined,
      shortNote: tput ? `Puncak ${num(tput.peak.value, 1)}${THIN_SP}Gbps` : undefined,
    },
    {
      id: 'online',
      label: 'Perangkat terpantau',
      value: `${num(counts.up)}/${num(counts.monitored)}`,
      spark: respSeries,
      sparkLabel: 'Perangkat merespons per jam',
      note: `${counts.down ? `${num(counts.down)} mati` : 'Semua merespons'}${counts.none ? `, ${num(counts.none)} tanpa data` : ''}`,
      tone: counts.down ? 'error' : undefined,
      wideOnly: true, // mockup HP: pita 2x2 empat angka
    },
  ]

  const liveLabel = stale ? `Tertunda${seen ? `, data terakhir ${fmtAgo(seen)} lalu` : ''}` : liveAt ? `Langsung, diperbarui ${time(liveAt)}` : 'Menyambung…'
  const bOptions = [{ value: ALL, label: 'Semua gedung' }, ...data.buildings.map((b) => ({ value: b.id, label: b.name }))]
  const bLabel = bld === ALL ? 'Semua gedung' : bName(bld)
  const bSelect = (
    <Selector
      size="md"
      label="Gedung"
      isLabelHidden
      width={narrow ? '100%' : 240}
      value={bld}
      options={bOptions}
      onChange={(v) => setBld(v)}
      hasSearch={bOptions.length > 8}
      renderValue={() => (
        <span className="flex w-full min-w-0 items-center gap-2">
          <Building2 aria-hidden="true" size={16} className="shrink-0 text-fg-muted" />
          <span className="shrink-0 text-fg-muted max-sm:hidden">Gedung</span>
          <span className="min-w-0 flex-1 truncate py-1">{bLabel}</span>
        </span>
      )}
    />
  )
  // Ponsel (mockup 390): gedung dan rentang satu baris di kepala halaman. Kepala jadi setinggi kepala Laporan (judul, subjudul
  // 2 baris tercadangkan, satu baris kontrol 40/44), jadi sub-menu Pemantauan|Laporan tidak melompat saat berpindah.
  const phoneFilters = (
    <div className="flex w-full min-w-0 items-center gap-2">
      <div className="min-w-0 flex-1">{bSelect}</div>
      <RangeControl size="md" short />
    </div>
  )
  const ticks = narrow ? timelineTicks.filter((_, i, arr) => i === 0 || i === arr.length - 1 || i === Math.round((arr.length - 1) / 3) || i === Math.round(((arr.length - 1) * 2) / 3)) : timelineTicks

  const linkKeyOf = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const existingPairs = useMemo(() => new Set(links.map((l) => linkKeyOf(l.a, l.b))), [links])
  const scopedNotOnMap = useMemo(
    () => (vTopo?.notOnMap ?? []).filter((n) => bld === ALL || scopedIds.has(n.device) || (n.remoteDevice !== null && scopedIds.has(n.remoteDevice))),
    [vTopo, bld, scopedIds],
  )
  const scopedMissing = useMemo(
    () => (vTopo?.missingInNetwork ?? []).filter((m) => bld === ALL || scopedIds.has(m.a) || scopedIds.has(m.b)),
    [vTopo, bld, scopedIds],
  )
  const addLinkToMap = (item: VendorNotOnMap) => {
    if (!item.remoteDevice || item.remoteDevice === item.device) return
    const k = linkKeyOf(item.device, item.remoteDevice)
    if (existingPairs.has(k)) {
      toast.info('Kabel tersebut sudah ada di peta.')
      return
    }
    const store = useDataStore.getState()
    const created = store.addLinks([{
      a: item.device,
      b: item.remoteDevice,
      kind: 'utp',
      portA: item.localPort || undefined,
      portB: item.remotePort || undefined,
    }])
    if (created.length) {
      if (item.protocol) store.updateLink(created[0], { label: `Discovery ${item.protocol}` })
      setAddedLinks((m) => ({ ...m, [k]: true }))
      toast.success(`Kabel ${nameOf(item.device)} ke ${nameOf(item.remoteDevice)} ditambahkan ke peta.`)
    } else {
      toast.error('Gagal menambahkan kabel ke peta.')
    }
  }
  const importDiscoveredDevice = (opts: { key: string; name: string; ip?: string | null; model?: string | null; librenms?: string; anchorDeviceId?: string; localPort?: string; remotePort?: string }) => {
    const anchor = opts.anchorDeviceId ? devFc.features.find((f) => f.properties.id === opts.anchorDeviceId) : undefined
    const targetBld = (anchor ? data.buildings.find((b) => b.id === anchor.properties.building) : undefined)
      ?? (bld !== ALL ? data.buildings.find((b) => b.id === bld) : undefined)
      ?? data.buildings[0]
    if (!targetBld) { toast.error('Belum ada gedung di peta untuk menempatkan perangkat.'); return }
    const level = anchor ? anchor.properties.level : (targetBld.floors[0]?.level ?? 0)
    const shape = floorShape(targetBld, level)
    const pt = interiorPoint(shape.outline as Pt[], shape)
    if (!pt) { toast.error(`Tidak menemukan titik dalam denah ${targetBld.name}.`); return }
    const store = useDataStore.getState()
    const ids = store.addDevices(targetBld.id, level, [{
      type: 'switch',
      pt,
      name: opts.name,
      ip: (opts.ip ?? '').trim(),
    }])
    if (!ids.length) { toast.error('Gagal mengimpor perangkat ke peta.'); return }
    store.updateDevice(ids[0], {
      ...(opts.model ? { model: opts.model } : {}),
      ...(opts.librenms ? { librenms: opts.librenms } : {}),
    })
    if (opts.anchorDeviceId) {
      store.addLinks([{
        a: opts.anchorDeviceId,
        b: ids[0],
        kind: 'utp',
        portA: opts.localPort || undefined,
        portB: opts.remotePort || undefined,
      }])
    }
    last.imported = { ...last.imported, [opts.key]: ids[0] }
    setImportedDevs(last.imported)
    toast.success(`Perangkat ${opts.name} diimpor ke ${targetBld.name}.`)
  }

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]} >
      <div className="mx-auto flex w-full max-w-360 flex-col gap-4 text-body text-fg sm:gap-6">
        <PageHeader
          title="Pemantauan"
          subtitle={narrow
            ? `${CAMPUS.short}, ${num(devs.length)} perangkat, ${RANGE_SHORT[range]}`
            : `${CAMPUS.short}, ${num(data.buildings.length)} gedung, ${num(scoped.length)} perangkat, ${RANGE_TEXT[range]}`}
          stack
        />
        {/* Bentuk atas sama dengan Laporan (QA 23d57a7: kepala 128 vs 76 membuat sub-menu melompat): kepala hanya judul +
            subjudul, sub-menu tepat di bawahnya, baris kontrol ponsel turun di bawah sub-menu. min-h-11 = tinggi sub-menu, yang baru
            dirender satu lukisan setelah halaman (menunggu jalur di store): tanpa itu isi di bawahnya turun 44 px */}
        <div className="block min-h-11 lg:hidden"><SubSwitch /></div>
        {narrow && phoneFilters}

        {/* Satu bilah filter (mockup): gedung dan rentang di kiri, status data dan ekspor di kanan. Ponsel: hanya status data */}
        <div className="flex flex-wrap items-center gap-2">
          {!narrow && bSelect}
          {!narrow && <RangeControl size="md" />}
          <span className="inline-flex min-w-0 items-center gap-2 text-caption text-fg-muted tabular-nums slashed-zero sm:ml-auto" aria-live="polite">
            <StatusDot variant={stale ? 'warning' : liveAt ? 'success' : 'neutral'} label={stale ? 'Data tertunda' : 'Data langsung'} />
            {liveLabel}
          </span>
          {!narrow && (
            <Button
              label={busy ? 'Menyiapkan…' : 'Ekspor Excel'}
              variant="secondary"
              size="md"
              isLoading={busy}
              icon={<Download aria-hidden="true" size={16} className="shrink-0" />}
              onClick={runExport}
            />
          )}
        </div>

        {staleMsg && (
          <div role="alert">
            <Notice status="warning" title={staleMsg} />
          </div>
        )}

        {metricsSource === 'dummy' && (
          <Notice
            status="info"
            title="Data telemetri contoh (dummy)"
            description="Metrik trafik, latensi detail, dan link backbone sedang menggunakan data simulasi."
          />
        )}

        <KpiBand items={kpis} label="Ringkasan telemetri" />

        {/* Desktop: grafik (lebar sisa) + Perlu perhatian (400), lalu garis waktu gedung selebar penuh; celah 16.
            Ponsel (mockup 390): Perlu perhatian, Ketersediaan per gedung, lalu grafik; kartu melebur ke halaman. */}
        <div className="flex flex-wrap items-stretch gap-6 sm:mt-2 sm:gap-4">
          <DashCard
            flat
            className="order-3 w-full xl:order-1 xl:w-auto xl:flex-1"
            title="Latensi dan paket hilang"
            subtitle={`Ping ke ${num(scoped.length)} perangkat${bld === ALL ? '' : ` di ${bLabel}`}, ${range === '1h' ? 'jendela 1 jam terbaru' : 'per jam (24 jam)'}`}
            bodyClassName="gap-4 px-6 pb-5 max-sm:px-0"
            footer={narrow ? undefined : (
              <>
                <span className="min-w-0 flex-1 text-caption text-fg-muted tabular-nums slashed-zero">
                  {downDevices.length ? (
                    downDevices.slice(0, 3).map((d, i) => (
                      <span key={d.id}>
                        {i > 0 && ', '}
                        {live[d.id]?.since && <span className="text-status-danger">{hhmm(live[d.id]!.since)}</span>} {d.name} mati
                      </span>
                    ))
                  ) : flat ?? (worst ? `Terendah ${pctOf(worst.up / worst.n)} pukul ${hhmm(worst.t)}` : 'Belum ada data')}
                </span>
                <CardLink href="/alarm" label="Buka di alarm" />
              </>
            )}
          >
            {!stats && !nmsErr ? (
              <Skeleton width="100%" height={328} radius={3} />
            ) : nmsErr && !stats ? (
              <ErrorState
                title="Gagal memuat statistik per jam"
                description="Endpoint /api/nms tidak dapat dijangkau."
                onRetry={() => { loadTelemetry() }}
              />
            ) : (
              // Dua grafik bertumpuk dengan sumbu x yang sama (bukan dua sumbu y dalam satu grafik): latensi lalu paket hilang
              <div className="flex grow flex-col gap-4">
                <ChartSlot ready={settled} height={176} fill><AreaChart
                  fill
                  title="Rata-rata latensi per jam"
                  labels={hourLabels}
                  height={176}
                  unit={`${THIN_SP}ms`}
                  // Latensi: pembulatan yang sama dengan KPI (< 10 satu desimal, selebihnya bulat)
                  fmt={(v) => num(v < 10 ? v : Math.round(v), v < 10 ? 1 : 0)}
                  marker={incident}
                  emptyText="Belum ada sampel latensi 24 jam terakhir."
                  series={[{ name: 'Latensi', values: rttSeries, tone: 'chart-1' }]}
                /></ChartSlot>
                <ChartSlot ready={settled} height={96}><AreaChart
                  title="Paket hilang per jam (ping gagal)"
                  labels={hourLabels}
                  height={96}
                  unit="%"
                  fmt={(v) => num(v, v < 10 ? 1 : 0)}
                  marker={incident && { index: incident.index, label: '' }}
                  emptyText="Belum ada data pemantauan 24 jam terakhir."
                  series={[{ name: 'Paket hilang', values: lossSeries, tone: 'chart-2' }]}
                /></ChartSlot>
              </div>
            )}
          </DashCard>

          <DashCard
            flat
            className="order-1 w-full xl:order-2 xl:w-100 xl:shrink-0"
            title="Perlu perhatian"
            count={downDevices.length > 0 ? <Badge variant="crit" size="md" label={`${num(downDevices.length)}${THIN_SP}mati`} /> : undefined}
            action={narrow ? <CardLink href="/perangkat" label="Perangkat" ariaLabel="Semua perangkat" /> : <span className="text-caption text-fg-muted">terburuk dulu</span>}
            footer={narrow ? undefined : (
              <>
                <span className="inline-flex min-w-0 flex-1 flex-wrap items-center gap-x-1 text-caption text-fg-muted tabular-nums">
                  {num(warnCount)} peringatan, {num(downDevices.length)} mati
                  {disconnected > 0 && <>, <DisconnectedMark /> {num(disconnected)} terputus</>}
                </span>
                <CardLink href="/perangkat" label="Semua perangkat" />
              </>
            )}
          >
            {!attention.length ? (
              <div className="px-6 pb-5 max-sm:px-0">
                <EmptyState
                  isCompact
                  icon={<EmptyFigure name="Hub" label="Hub: semua perangkat normal" />}
                  title="Semua perangkat terpantau normal"
                  description="Tidak ada perangkat mati, anomali, atau latensi di atas ambang."
                />
              </div>
            ) : (
              <AttentionList label="Perangkat yang perlu perhatian">
                {attention.slice(0, ATTENTION_SHOWN).map((a) => {
                  const d = devById.get(a.id)
                  const down = a.level === 'down'
                  const aff = impactEach.get(a.id) ?? 0
                  const m = metricById.get(a.id)
                  const series = stats?.devices[a.id]?.series ?? []
                  const trend = down
                    ? series.filter((h) => h.n).map((h) => (h.up / h.n) * 100)
                    : series.map((h) => h.avg).filter((v): v is number => v !== null)
                  const since = live[a.id]?.since
                  const head = down
                    ? since ? `Mati ${fmtAgo(since)}` : 'Mati'
                    : a.level === 'latency' && typeof m?.latencyMs === 'number' ? ms(m.latencyMs) : a.detail
                  const sub = down
                    ? aff > 0 ? <><DisconnectedMark />{num(aff)} terputus</> : 'Status manual'
                    : a.level === 'latency' && latencyTarget !== undefined ? `ambang ${ms(latencyTarget)}` : a.level === 'anomaly' ? 'Anomali' : undefined
                  return (
                    <AttentionRow
                      key={a.id}
                      tone={down ? 'error' : 'warning'}
                      dotLabel={down ? STATUS_LABEL.down : STATUS_LABEL.warning}
                      title={a.name}
                      meta={d ? placeOf(d).join(', ') : a.building}
                      spark={!narrow && trend.length > 1 ? <Sparkline values={trend} label={`Tren ${a.name}`} tone={down ? 'error' : 'warning'} width={64} height={24} /> : undefined}
                      value={head}
                      sub={sub}
                      href={a.href}
                      label={`${a.action} ${a.name}`}
                    />
                  )
                })}
              </AttentionList>
            )}
          </DashCard>

          {/* Ketersediaan per gedung per jam: warna = status terburuk gedung pada jam itu */}
          <DashCard
            flat
            className="order-2 w-full xl:order-3"
            title="Ketersediaan per gedung"
            subtitle={narrow ? undefined : 'Per jam, 24 jam terakhir. Warna mengikuti status terburuk di gedung.'}
            action={narrow ? <span className="text-caption text-fg-muted">per jam</span> : <TimelineLegend />}
            bodyClassName="px-6 pb-4 max-sm:px-0 max-sm:pt-2"
          >
            {!perBuilding.length ? (
              <EmptyState icon={<EmptyFigure name="Router" label="Router: belum ada perangkat" />} isCompact title="Belum ada perangkat" description="Tambahkan gedung dan perangkat pada peta Digital twin." />
            ) : !stats && !nmsErr ? (
              <Skeleton width="100%" height={perBuilding.length * 32 + 24} radius={3} />
            ) : !stats ? (
              // Tanpa telemetri per jam: status sekarang per gedung tetap tampil
              <GroupList label="Status per gedung">
                {perBuilding.map((b, i) => (
                  <GroupRow
                    key={b.id}
                    first={i === 0}
                    lead={<StatusDot variant={b.state === 'down' ? 'error' : b.state === 'warn' ? 'warning' : b.state === 'up' ? 'success' : 'neutral'} label={STATE_LABEL[b.state]} />}
                    title={b.name}
                    meta={b.monitored ? `${b.monitored - b.down}/${b.monitored} merespons${b.total > b.monitored ? `, ${b.total - b.monitored} tanpa data` : ''}` : 'tanpa data'}
                    trail={STATE_LABEL[b.state]}
                    href={`/digital-twin?b=${encodeURIComponent(b.id)}`}
                  />
                ))}
              </GroupList>
            ) : (
              <AvailabilityTimeline rows={timeline} ticks={ticks} />
            )}
          </DashCard>
        </div>

        {/* Trafik router core dan tekanan infrastruktur */}
        <TrafficSection />

        {/* Pola topologi */}
        <DashCard
          flat
          title="Pola topologi"
          subtitle={bld === ALL ? cls.overall : `${bLabel}: ${cls.overall}`}
          action={<Text type="supporting" color="secondary" hasTabularNumbers><Ticker value={patterns.length} /> pola</Text>}
          bodyClassName="px-6 pb-5 max-sm:px-0"
          footer={
            patterns.length > PATTERNS_SHOWN ? (
              <Button
                label={allPatterns ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${num(patterns.length)})`}
                className="-ms-3"
                variant="ghost"
                size="sm"
                aria-expanded={allPatterns}
                onClick={() => setAllPatterns((v) => !v)}
              />
            ) : undefined
          }
        >
          {!patterns.length ? (
            <EmptyState icon={<EmptyFigure name="Rebuild" label="Rebuild: belum ada pola topologi" />}
              isCompact
              title="Belum ada pola topologi"
              description="Tambahkan kabel antar perangkat di mode edit Digital twin."
            />
          ) : (
            <>
              {/* Tabel hanya bila kartu >= 48rem (D5); di bawahnya baris daftar supaya kolom tidak membungkus tak rata */}
              <div className="hidden @3xl:block">
                <Table
                  data={shownPatterns}
                  idKey={({ p }) => p.id}
                  density="compact"
                  columns={[
                    { key: 'pola', header: 'Pola', renderCell: ({ p }) => <Text type="body" weight="emphasis">{KIND_NAME[p.kind]}</Text> },
                    { key: 'anggota', header: 'Anggota', renderCell: ({ p }) => <span className="block overflow-hidden text-ellipsis whitespace-nowrap text-caption text-fg-muted" title={describe(p)}>{describe(p)}</span> },
                    {
                      key: 'kesehatan',
                      header: 'Kesehatan',
                      renderCell: ({ h }) => {
                        const hb = HEALTH_TONE[h.health]
                        return <StatusText tone={hb.tone} label={h.detail ? `${hb.label}: ${h.detail}` : hb.label} />
                      },
                    },
                  ]}
                />
              </div>
              <div className="flex flex-col @3xl:hidden">
                <GroupList label="Daftar pola topologi">
                  {shownPatterns.map(({ p, h }, i) => {
                    const hb = HEALTH_TONE[h.health]
                    return (
                      <GroupRow
                        key={p.id}
                        first={i === 0}
                        lead={<StatusDot variant={TONE_DOT[hb.tone]} label={hb.label} />}
                        title={KIND_NAME[p.kind]}
                        meta={[describe(p), h.detail].filter(Boolean).join(', ')}
                        trail={hb.label}
                      />
                    )
                  })}
                </GroupList>
              </div>
            </>
          )}
        </DashCard>

        {/* Discovery & Sinkronisasi L2 (VendorHub + LibreNMS) */}
        <DashCard
          flat
          title="Discovery & Sinkronisasi L2"
          subtitle={
            vTopoStatus === 'ready' && vTopo?.at
              ? `Perbandingan kabel peta terhadap neighbor LLDP/CDP/MNDP, dicek ${time(vTopo.at)}`
              : 'Bandingkan kabel pada peta dengan neighbor L2 dan perangkat belum terdaftar'
          }
          bodyClassName="px-6 pb-5 max-sm:px-0"
          action={
            <Button
              size="sm"
              variant="secondary"
              label="Muat ulang"
              icon={<RefreshCw aria-hidden="true" size={16} className="shrink-0" />}
              onClick={() => { loadTelemetry() }}
            />
          }
        >
          {vTopoStatus === 'loading' ? (
            <Skeleton width="100%" height={224} radius={3} />
          ) : vTopoStatus === 'off' && !L?.unmatchedLnms.length ? (
            <EmptyState
              isCompact
              icon={<EmptyFigure name="Dish" label="Dish: discovery L2 belum aktif" />}
              title="Discovery L2 belum aktif"
              description="Aktifkan NETMAP_VENDOR_MODE atau integrasi LibreNMS pada server untuk mendeteksi neighbor LLDP/CDP/MNDP."
            />
          ) : vTopoStatus === 'error' && !L?.unmatchedLnms.length ? (
            <EmptyState
              isCompact
              icon={<EmptyFigure name="Dish" label="Dish: discovery L2 gagal dimuat" />}
              title="Data discovery L2 tidak tersedia"
              description="Endpoint /api/vendors/topology tidak merespons atau belum diaktifkan di server ini."
            />
          ) : scopedNotOnMap.length === 0 && scopedMissing.length === 0 && !(L?.unmatchedLnms.length) ? (
            <EmptyState
              isCompact
              icon={<EmptyFigure name="Patch" label="Patch: topologi L2 sesuai peta" />}
              title="Topologi L2 sesuai dengan peta"
              description={vTopo ? `${num(vTopo.confirmed.length)} kabel terkonfirmasi tanpa perbedaan.` : 'Belum ada temuan perbedaan dari discovery.'}
            />
          ) : (
            <div className="flex flex-col gap-5">
              {scopedNotOnMap.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className="text-caption font-emphasis text-fg">Belum ada di peta ({num(scopedNotOnMap.length)})</h3>
                  <ul className="nm-divide-rule flex flex-col">
                    {scopedNotOnMap.map((item, idx) => {
                      const pairKey = item.remoteDevice ? linkKeyOf(item.device, item.remoteDevice) : ''
                      const alreadyMapped = !!(item.remoteDevice && (existingPairs.has(pairKey) || addedLinks[pairKey]))
                      const impKey = `l2:${item.device}:${item.localPort}:${item.remote}`
                      const imported = devById.has(importedDevs[impKey])
                      return (
                        <li key={`${item.device}-${item.localPort}-${item.remote}-${idx}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <StatusText tone="warning" label="notOnMap" />
                              <span className="text-body font-emphasis text-fg">
                                {nameOf(item.device)} ({item.localPort || '?'}) ke {item.remoteDevice ? nameOf(item.remoteDevice) : item.remote}{item.remotePort ? ` (${item.remotePort})` : ''}
                              </span>
                            </div>
                            <span className="text-caption text-fg-muted">
                              Protokol {item.protocol}{item.remoteIp ? `, IP ${item.remoteIp}` : ''}{item.remoteDevice ? '' : ', perangkat belum ada di peta'}
                            </span>
                          </div>
                          {editor && (
                            item.remoteDevice ? (
                              <Button
                                size="sm"
                                variant="secondary"
                                label={alreadyMapped ? 'Sudah di peta' : 'Tambahkan ke peta'}
                                icon={<Plus aria-hidden="true" size={16} className="shrink-0" />}
                                isDisabled={alreadyMapped}
                                onClick={() => addLinkToMap(item)}
                              />
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                label={imported ? 'Diimpor' : 'Impor perangkat'}
                                icon={<Plus aria-hidden="true" size={16} className="shrink-0" />}
                                isDisabled={imported}
                                onClick={() => importDiscoveredDevice({
                                  key: impKey,
                                  name: item.remote,
                                  ip: item.remoteIp,
                                  anchorDeviceId: item.device,
                                  localPort: item.localPort,
                                  remotePort: item.remotePort,
                                })}
                              />
                            )
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {scopedMissing.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className="text-caption font-emphasis text-fg">Tidak terlihat di jaringan ({num(scopedMissing.length)})</h3>
                  <ul className="nm-divide-rule flex flex-col">
                    {scopedMissing.map((m, idx) => (
                      <li key={`${m.a}-${m.b}-${idx}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <StatusText tone="down" label="missingInNetwork" />
                          <span className="text-body text-fg">{nameOf(m.a)} ke {nameOf(m.b)}</span>
                        </div>
                        <span className="text-caption text-fg-muted">Kabel ada di peta, tidak muncul di LLDP/CDP/MNDP</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {L && L.unmatchedLnms.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className="text-caption font-emphasis text-fg">Perangkat LibreNMS belum di peta ({num(L.unmatchedLnms.length)})</h3>
                  <ul className="nm-divide-rule flex flex-col">
                    {L.unmatchedLnms.map((d) => {
                      const impKey = `lnms:${d.device_id}`
                      const imported = devById.has(importedDevs[impKey])
                      return (
                        <li key={d.device_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <div className="flex min-w-0 flex-1 flex-col">
                            <span className="text-body font-emphasis text-fg wrap-anywhere">{d.sysName || d.hostname}</span>
                            <span className="text-caption text-fg-muted tabular-nums slashed-zero">{[d.ip ?? NONE, d.hardware ?? ''].filter(Boolean).join(', ')}</span>
                          </div>
                          {editor && (
                            <Button
                              size="sm"
                              variant="secondary"
                              label={imported ? 'Diimpor' : 'Impor perangkat'}
                              icon={<Plus aria-hidden="true" size={16} className="shrink-0" />}
                              isDisabled={imported}
                              onClick={() => importDiscoveredDevice({
                                key: impKey,
                                name: d.sysName || d.hostname,
                                ip: d.ip,
                                model: d.hardware,
                                librenms: String(d.device_id),
                              })}
                            />
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </DashCard>

        {/* Kondisional LibreNMS: Alert 7 col + Pencocokan 5 col */}
        {L && (
          <div className="grid items-stretch grid-cols-1 gap-6 sm:gap-4 xl:grid-cols-12">
            <DashCard
              flat
              className="xl:col-span-7"
              title="Alert LibreNMS"
              subtitle={`${num(lAlerts.length)} alert aktif dari server LibreNMS`}
              bodyClassName="px-6 pb-5 max-sm:px-0"
              action={
                <Button
                  label="Buka LibreNMS"
                  variant="secondary"
                  size="sm"
                  href={`${L.url}/alerts`}
                  target="_blank"
                  rel="noreferrer"
                  icon={<ExternalLink aria-hidden="true" size={16} className="shrink-0" />}
                />
              }
            >
              {!lAlerts.length ? (
                <EmptyState icon={<EmptyFigure name="Dish" label="Dish: tidak ada alert LibreNMS" />} isCompact title="Tidak ada alert LibreNMS" description="Semua rule alert pada server LibreNMS berada dalam keadaan normal." />
              ) : (
                <div tabIndex={0} role="region" aria-label="Daftar alert LibreNMS" className="max-h-80 overflow-y-auto">
                  <ul className={cn('nm-divide-rule', 'flex flex-col')}>
                    {lAlerts.map((a) => {
                      const d = a.netmap ? devById.get(a.netmap) : undefined
                      return (
                        <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 pt-3 pb-3 first:pt-0 last:pb-0">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <StatusText tone={SEV_TONE[a.severity] ?? 'neutral'} label={SEV_LABEL[a.severity] ?? a.severity} />
                            <div className="min-w-0 flex-1">
                              <div className="wrap-anywhere text-fg font-emphasis">{a.name}</div>
                              <div className="min-w-0 wrap-anywhere text-caption text-fg-muted">
                                {d?.name ?? a.hostname}{d ? '' : ' (belum di peta)'}, {a.timestamp}
                              </div>
                            </div>
                          </div>
                          {d && <Button label="Peta" variant="secondary" size="sm" onClick={() => openMap(d)} />}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </DashCard>

            <DashCard
              flat
              className="xl:col-span-5"
              title="Pencocokan LibreNMS"
              subtitle="Dicocokkan lewat kolom LibreNMS, IP, atau sysName/hostname"
              bodyClassName="px-6 pb-5 max-sm:px-0"
              action={<Text type="supporting" color="secondary" hasTabularNumbers>{num(lMatched)} dari {num(devs.length)} cocok</Text>}
            >
              {!L.unmatchedLnms.length && !L.unmatchedNet.length ? (
                <EmptyState icon={<EmptyFigure name="Patch" label="Patch: semua perangkat cocok" />} isCompact title="Semua perangkat cocok" description="Seluruh perangkat peta dan LibreNMS telah terhubung." />
              ) : (
                <div className="flex flex-col gap-3">
                  {L.unmatchedLnms.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-fg text-caption font-emphasis">Di LibreNMS, belum di peta ({num(L.unmatchedLnms.length)})</h3>
                      <ul className={cn('nm-divide-rule', 'max-h-36 overflow-y-auto')}>
                        {L.unmatchedLnms.map((d) => (
                          <li key={d.device_id} className="flex items-center justify-between gap-2 min-h-11 py-2">
                            <span className="min-w-0 wrap-anywhere text-caption">{d.sysName || d.hostname}</span>
                            <span className="shrink-0 text-fg-muted text-caption tabular-nums slashed-zero">{d.ip ?? NONE}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {L.unmatchedNet.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-fg text-caption font-emphasis">Di peta, belum ada di LibreNMS ({num(L.unmatchedNet.length)})</h3>
                      <ul className={cn('nm-divide-rule', 'max-h-36 overflow-y-auto')}>
                        {L.unmatchedNet.map((id) => {
                          const d = devById.get(id)
                          return d ? (
                            <li key={id} className="flex items-center justify-between gap-2 min-h-11 py-2">
                              <span className="min-w-0 wrap-anywhere text-caption">{d.name}</span>
                              <span className="shrink-0 text-fg-muted text-caption tabular-nums slashed-zero">{d.ip || 'tanpa IP'}</span>
                            </li>
                          ) : null
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </DashCard>
          </div>
        )}

        <div className="rule-t flex flex-wrap items-center gap-x-3 gap-y-2 pt-3 text-caption text-fg-muted">
          <span className="min-w-0 flex-1">
            Sumber status: {SOURCE_NAME[source]}
            {seen && source !== 'server' ? `, data terakhir ${fmtAgo(seen)} lalu` : ''}. Status diperbarui tiap 10 dtk, telemetri tiap 30 dtk.
          </span>
          {L && (
            <a
              href={L.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-interactive max-lg:min-h-11 hover:underline underline-offset-4 font-emphasis"
            >
              Buka dashboard LibreNMS
              <ExternalLink aria-hidden="true" size={16} className="shrink-0" />
            </a>
          )}
          {/* HP: ekspor turun ke kaki halaman (bilah filter atas hanya status data) */}
          {narrow && (
            <Button
              label={busy ? 'Menyiapkan…' : 'Ekspor Excel'}
              variant="secondary"
              size="sm"
              isLoading={busy}
              icon={<Download aria-hidden="true" size={16} className="shrink-0" />}
              onClick={runExport}
            />
          )}
        </div>
      </div>
    </Shell>
  )
}

export default function MonitoringPage() {
  const data = useDataStore((s) => s.data)
  const error = useDataStore((s) => s.error)
  const narrow = useMedia('(width < 40rem)')

  if (data) return <Monitoring data={data} />
  // H18: judul halaman tetap tampil selama memuat; blok data memakai DataState (batas 10 dtk, Coba lagi).
  // Ponsel: baris kontrol kepala dicadangkan (40/44) supaya kepala dan sub-menu tidak bergeser saat data tiba.
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]}>
      <div className="mx-auto flex w-full max-w-360 flex-col gap-4 text-body text-fg sm:gap-6">
        <PageHeader
          title="Pemantauan"
          subtitle={`${CAMPUS.short}, 24 jam terakhir`}
          stack
        />
        <div className="block min-h-11 lg:hidden"><SubSwitch /></div>
        {narrow && <span aria-hidden="true" className="block h-10 w-full rounded-pill bg-skeleton coarse:h-11" />}
        <DataState
          label="data perangkat"
          loading
          error={error}
          onRetry={retryData}
          className="mx-auto w-full max-w-112"
          skeleton={<MonitoringSkeleton />}
        />
      </div>
    </Shell>
  )
}
