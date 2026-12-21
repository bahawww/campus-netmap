// Konsol (tab Konsol di detail perangkat): diagnosis BACA SAJA lewat /api/console (server/console.ts). Server belum punya shell,
// input bebas, akses tulis, maupun sesi SSH, jadi UI hanya menampilkan state yang benar-benar ada: memuat, siap, menjalankan,
// tanpa IP, dan gagal dimuat. Layar keluaran selalu gelap di tema apa pun (skop .dark bersarang -> token light-dark() gelap).
// Tata letak dipicu lebar WADAH (@container), bukan viewport: di panel detail yang sempit (desktop) kolom ditumpuk dan layar
// terminal tampil lebih dulu, jadi kartu tidak lagi terjepit satu kata per baris.
import { useEffect, useRef, useState } from 'react'
import { Button, Notice, StatusDot } from '../ui'
import { useMe } from '../collab'
import { AtSign, Cable, CornerDownLeft, Download, History, Lock, Play, RefreshCw, Route, Router, Send, type Icon } from '../icons'
import { authed } from '../live'
import { ROLE } from '../account/roles'
import { unit } from '../format'
import { onLinkClick } from '../router'
import { cn } from '../ui/cn'
import './DeviceConsole.css'

interface Command { id: string; label: string; line: string }
interface Info { ip: string; via?: 'probe' | 'server'; note?: string; commands: Command[]; history: { t: number; user: string; detail: string }[] }
interface ConsoleEntry { key: number; line: string; output: string; ok: boolean | null; ms?: number; via?: 'probe' | 'server'; note?: string }

const hm = (t: number) => new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t)
const stamp = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')

// Ikon per id perintah dari server; perintah baru tanpa ikon memakai Play
const ICON: Record<string, Icon> = { ping: Send, 'ping-uplink': Router, traceroute: Route, ports: Cable, dns: AtSign }

/** Teks polos keluaran konsol untuk diunduh, urutan sama dengan layar. */
function consoleLog(name: string, ip: string, entries: ConsoleEntry[]): string {
  const head = `# Konsol ${name} (${ip || 'tanpa IP'}), baca saja\n`
  return head + entries.map((e) => `\n$ ${e.line}\n${e.output}${e.ms === undefined ? '' : `\n# ${e.ok ? 'selesai' : 'gagal'} dalam ${unit(e.ms / 1000, 'detik', 1)}`}\n`).join('')
}

export function DeviceConsole({ id, name }: { id: string; name: string }) {
  const [info, setInfo] = useState<Info | null>(null)
  const [error, setError] = useState('')
  const [entries, setEntries] = useState<ConsoleEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [started] = useState(() => Date.now())
  const me = useMe()
  const screen = useRef<HTMLDivElement>(null)
  const seq = useRef(0)
  const url = `/api/console/${encodeURIComponent(id)}`

  const load = () => fetch(url).then(authed).then(async (r) => {
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${r.status}`)
    setInfo((await r.json()) as Info)
    setError('')
  }).catch((e: Error) => setError(e.message))
  useEffect(() => { void load() }, [url]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const el = screen.current; if (el) el.scrollTop = el.scrollHeight }, [entries])

  const run = async (c: Command) => {
    const key = ++seq.current
    setBusy(true)
    setEntries((e) => [...e, { key, line: c.line, output: 'menjalankan…', ok: null }])
    const done = (p: Partial<ConsoleEntry>) => setEntries((e) => e.map((x) => (x.key === key ? { ...x, ...p } : x)))
    try {
      const r = authed(await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ command: c.id }) }))
      const v = (await r.json()) as { ok?: boolean; output?: string; ms?: number; via?: 'probe' | 'server'; note?: string; error?: string }
      done(r.ok ? { ok: !!v.ok, output: v.output ?? '', ms: v.ms, via: v.via, note: v.note } : { ok: false, output: v.error ?? `HTTP ${r.status}` })
    } catch { done({ ok: false, output: 'Server tidak bisa dihubungi.' }) }
    setBusy(false)
    void load()
  }

  const download = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([consoleLog(name, info?.ip ?? '', entries)], { type: 'text/plain' }))
    a.download = `konsol-${id}-${stamp(Date.now())}.txt`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const ip = info?.ip ?? ''
  const via = info?.via
  const viaLabel = via === 'probe' ? 'Lewat probe kampus' : via === 'server' ? 'Dari server' : null
  const noIp = !!info && !info.commands.length
  const status = error ? { variant: 'neutral' as const, text: 'Konsol tidak tersedia' }
    : !info ? { variant: 'neutral' as const, text: 'Memuat' }
    : noIp ? { variant: 'neutral' as const, text: 'Tanpa IP' }
    : { variant: 'success' as const, text: busy ? 'Menjalankan' : 'Siap' }
  const auditHref = `/akses?tab=log&aksi=konsol.jalankan&cari=${encodeURIComponent(id)}`

  return (
    <div className="@container min-w-0">
      <div className="nm-console-grid grid gap-4">
        {/* Mockup .qcard: padding 16 atas-bawah, isi 20 kiri-kanan; baris perintah min 52, judul 13/500, perintah mono 12 */}
        <section aria-label="Diagnosis cepat" className="nm-console-diag flex min-w-0 flex-col rounded-card border border-line bg-surface py-4 phone:gap-3 phone:border-0 phone:bg-transparent phone:py-0">
          <div className="flex flex-col gap-1 px-5 pb-2 phone:sr-only">
            <h2 className="m-0 text-body font-emphasis text-fg">Diagnosis cepat</h2>
            <p className="m-0 text-caption text-fg-muted">Aman di sesi baca saja. Klik untuk menjalankan.</p>
          </div>

          {!!info?.commands.length && (
            <ul className="m-0 flex list-none flex-col p-0 phone:-mx-4 phone:flex-row phone:gap-2 phone:overflow-x-auto phone:px-4">
              {info.commands.map((c) => {
                const Glyph = ICON[c.id] ?? Play
                return (
                  // Tombol selebar kartu (w-full) dengan padding 20 di dalamnya: latar hover penuh, baris mono panjang terpotong
                  // elipsis dan ikon tidak keluar kartu (QA 868b9cb: scrollWidth 294 > 286)
                  <li key={c.id} className="min-w-0 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void run(c)}
                      title={c.line}
                      className="flex min-h-13 w-full cursor-pointer items-center gap-3 px-5 py-2 text-left text-fg enabled:hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive disabled:cursor-default disabled:opacity-40 phone:w-auto phone:h-8 phone:min-h-8 phone:rounded-pill phone:border phone:border-line-strong phone:px-3 phone:py-0 phone:focus-visible:outline-offset-2 wide:coarse:h-11 phone:coarse:h-11"
                    >
                      <Glyph aria-hidden="true" width={16} height={16} className="shrink-0 text-fg-subtle phone:hidden" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-caption font-emphasis phone:whitespace-nowrap">{c.label}</span>
                        <span className="truncate tabular-nums text-caption text-fg-muted slashed-zero phone:hidden">{c.line}</span>
                      </span>
                      <CornerDownLeft aria-hidden="true" width={16} height={16} className="shrink-0 text-fg-subtle phone:hidden" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {noIp && <p className="m-0 px-5 text-caption text-fg-muted phone:px-0">Perangkat ini belum punya alamat IP yang sah, jadi belum bisa didiagnosis.</p>}

          {!!info?.history.length && (
            <div className="mx-5 mt-2 flex flex-col border-t border-line pt-2 phone:hidden">
              <h3 className="m-0 py-2 text-body font-emphasis text-fg">Perintah tadi</h3>
              <ul className="m-0 list-none p-0">
                {info.history.map((h, i) => (
                  <li key={i} className="flex min-h-8 items-center gap-2 text-caption" title={`${h.detail}, ${h.user}, ${hm(h.t)}`}>
                    <span className="min-w-0 flex-1 truncate tabular-nums text-fg slashed-zero">{h.detail}</span>
                    <span className="shrink-0 text-fg-muted tabular-nums slashed-zero">{hm(h.t)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <a href={auditHref} onClick={(e) => onLinkClick(e)} className="mx-5 mt-auto inline-flex items-center gap-1 self-start rounded-badge pt-3 text-caption text-interactive underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive phone:hidden">
            <History aria-hidden="true" width={16} height={16} className="shrink-0" />
            Lihat log audit konsol
          </a>
        </section>

        {/* Mockup .tcard2: bilah status 56 (13/500), layar 13/20 mono, kaki 40 (12). Ponsel: selebar layar tanpa sisi bulat (.mstrip) */}
        <section aria-label={`Keluaran konsol ${name}`} className="flex min-w-0 flex-col overflow-hidden rounded-card border border-line bg-surface phone:-mx-4 phone:rounded-none phone:border-x-0">
          <header className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line ps-5 pe-3 py-2 phone:min-h-10 phone:px-4">
            <span className="flex min-w-0 flex-1 items-center gap-2 text-caption">
              <StatusDot variant={status.variant} label={status.text} />
              <span className="shrink-0 font-emphasis text-fg">{status.text}</span>
              {ip && <span className="truncate text-fg-muted tabular-nums slashed-zero phone:hidden">{ip}</span>}
              {/* Akses tulis (persetujuan Admin, 15 menit) belum punya API: tanpa tombol palsu, keadaannya dinyatakan apa adanya */}
              <span title="Akses tulis belum tersedia di server ini" className="inline-flex h-5 shrink-0 items-center rounded-badge bg-surface-subtle px-2 text-caption font-emphasis text-fg-muted">Baca saja</span>
              {viaLabel && (
                <span className="inline-flex h-5 shrink-0 items-center rounded-badge border border-line-strong px-2 text-caption text-fg-muted">
                  {viaLabel}
                </span>
              )}
            </span>
            <span className="hidden shrink-0 text-caption text-fg-muted @3xl:inline">Akses tulis belum tersedia</span>
            {entries.length > 0 && (
              <>
                <Button size="sm" variant="ghost" label="Unduh log" icon={<Download aria-hidden="true" width={16} height={16} />} isDisabled={busy} onClick={download} className="phone:hidden" />
                <Button size="sm" variant="ghost" label="Bersihkan" isDisabled={busy} onClick={() => setEntries([])} />
              </>
            )}
          </header>

          {info?.note && (
            <div className="border-b border-line px-5 py-3 phone:px-4">
              <Notice status="warning" title={info.note} />
            </div>
          )}

          <div className="relative">
            {/* Layar terminal tetap gelap di mode terang (keputusan desain 6): kelas dark membuat token di dalamnya bernilai gelap */}
            <div ref={screen} role="log" aria-live="polite" aria-busy={busy} tabIndex={0} className="dark nm-console-screen overflow-auto bg-canvas px-5 py-4 tabular-nums text-caption text-fg-muted slashed-zero phone:px-4 phone:py-3 phone:text-caption focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive">
              {/* div, bukan p: :where(p) di src/index.css memaksa Inter 14 + teks utama, sehingga layar tidak lagi mono.
                  Warna mockup: keluaran abu (text2), perintah putih, prompt dan baris sistem abu tersier. */}
              <div className={cn('flex flex-col gap-5', error && 'opacity-40')}>
                <div className="text-fg-subtle">
                  <div className="wrap-anywhere">Diagnosis {name} ({ip || 'tanpa IP'}) {via === 'probe' ? 'lewat probe kampus' : 'dari server Campus NetMap'}, {hm(started)}</div>
                  <div>Baca saja. Perintah yang mengubah konfigurasi tidak tersedia di konsol ini.</div>
                </div>
                {!entries.length && !error && <div className="text-fg-subtle">Pilih perintah diagnosis untuk melihat keluarannya di sini.</div>}
                {entries.map((e) => (
                  <div key={e.key}>
                    <div className="wrap-anywhere"><span className="text-fg-subtle">netmap$ </span><span className="text-fg">{e.line}</span></div>
                    <pre className={cn('m-0 tabular-nums whitespace-pre-wrap wrap-anywhere', e.ok === null ? 'text-fg-subtle' : e.ok ? 'text-fg-muted' : 'text-status-warn')}>{e.output}</pre>
                    {e.note && <div className="text-status-warn">{e.note}</div>}
                    {e.ms !== undefined && (
                      <div className={e.ok ? 'text-status-ok' : 'text-fg-subtle'}>
                        {e.ok ? 'selesai' : 'gagal'} dalam {unit(e.ms / 1000, 'detik', 1)}
                        {e.via ? ` (${e.via === 'probe' ? 'probe kampus' : 'server'})` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {error && (
              <div className="absolute inset-0 flex items-center justify-center p-4 phone:items-end">
                <div role="alert" className="flex w-full max-w-120 flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-modal">
                  <div>
                    <h3 className="m-0 text-body font-emphasis text-fg">Konsol tidak bisa dibuka</h3>
                    <p className="m-0 text-body text-fg-muted wrap-anywhere">{error}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 phone:flex-col">
                    <Button size="md" variant="primary" label="Coba lagi" icon={<RefreshCw aria-hidden="true" width={16} height={16} />} onClick={() => void load()} />
                    {entries.length > 0 && <Button size="md" variant="secondary" label="Unduh log" icon={<Download aria-hidden="true" width={16} height={16} />} onClick={download} />}
                  </div>
                </div>
              </div>
            )}
          </div>

          <footer className="flex min-h-10 items-center gap-2 border-t border-line px-5 py-2 text-caption text-fg-muted phone:px-4">
            <Lock aria-hidden="true" width={16} height={16} className="shrink-0 text-fg-subtle" />
            <span className="min-w-0 flex-1 phone:hidden">Sesi milik {me.name}{me.role ? ` (${ROLE[me.role].label})` : ''}, semua perintah masuk log audit</span>
            <span className="hidden min-w-0 flex-1 truncate phone:inline">Semua perintah masuk log audit</span>
            <span className="shrink-0 tabular-nums slashed-zero">Mulai {hm(started)}, {entries.length} perintah</span>
          </footer>
        </section>
      </div>
    </div>
  )
}
