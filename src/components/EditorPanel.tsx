import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useIssues } from '../checks'
import { follow, me, undoAll } from '../collab'
import { textOn, cx, h3, hint } from '../ui'
import { ArrowLeft, ArrowRight, Check, CircleHelp, Database, Eye, Layers, MoreVertical, PanelLeftClose, PencilRuler, RotateCcw, Search, ShieldCheck, SlidersHorizontal, X } from '../icons'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { InlineConfirm } from './ui/InlineConfirm'
import { TabPanel } from './TabPanel'
import { useEditorCtx } from './editor/ctx'
import BuildingSection from './editor/BuildingSection'
import DataPanel from './editor/DataPanel'
import HelpPanel from './editor/HelpPanel'
import SelectionInspector from './editor/SelectionInspector'
import StructureTab from './editor/StructureTab'
import ToolsTab from './editor/ToolsTab'
import CheckTab from './editor/CheckTab'
import ListTab from './editor/ListTab'
import { RotateFlip } from './editor/shared'

// Cangkang panel editor: header, tab, dan kaki. Isi tiap tab ada di ./editor/*; state & turunan data bersama di ./editor/ctx.
// topHost / inspectorHost: slot di atas peta (desktop). Kosong (ponsel) = Selesai, status, dan inspektor tetap di dalam panel/sheet.
export default function EditorPanel({ onCollapse, topHost, inspectorHost }: { onCollapse?: () => void; topHost?: HTMLElement | null; inspectorHost?: HTMLElement | null }) {
  const ctx = useEditorCtx()
  const issues = useIssues((s) => s.issues)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmUndoAll, setConfirmUndoAll] = useState(false)
  const menuWrapRef = useRef<HTMLDivElement>(null)
  const menuBtnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setMenuOpen(false)
        menuBtnRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  // Konfirmasi "Urungkan semua" batal sendiri bila riwayat sesi habis, agar tidak muncul lagi tanpa diminta
  const hasPast = !!ctx?.past
  useEffect(() => { if (!hasPast) setConfirmUndoAll(false) }, [hasPast])

  if (!ctx) return null
  const { ed, select, setEditing, draft, past, sync, synced, peers, following, myName, tab, setTab, setDismissedSelKey, showData, setShowData, hasSelection, selKey, showInspector, selSummary } = ctx
  const inlineInspector = showInspector && !inspectorHost
  const tabActive = !inlineInspector && !showData && !ed.help

  const syncState = sync === 'offline'
    ? { label: 'Offline', textCls: 'text-(--color-error)', dotCls: 'bg-(--color-error)', title: 'Offline: perubahan tersimpan di browser dan dikirim saat tersambung lagi' }
    : sync === 'online' && synced
      ? { label: 'Tersimpan', textCls: 'text-(--color-success)', dotCls: 'bg-(--color-success)', title: 'Perubahan langsung dikirim ke semua orang yang membuka peta ini dan disimpan otomatis di server' }
      : { label: 'Menyambung', textCls: 'text-(--color-muted)', dotCls: 'animate-pulse bg-(--color-muted) motion-reduce:animate-none', title: 'Menyambung dan menyinkronkan ke server…' }

  const startUndoAll = () => {
    setMenuOpen(false)
    setConfirmUndoAll(true)
  }

  const inspectorPortal = inspectorHost && hasSelection ? createPortal(
    <section aria-label="Properti pilihan" className="map-float pointer-events-auto flex max-h-full min-h-0 flex-col overflow-hidden">
      <div className="flex flex-none items-center justify-between gap-2 border-b border-(--color-border) py-2 pr-2 pl-4">
        <span className="min-w-0 truncate text-caption font-title text-(--color-fg)">{selSummary}</span>
        <IconButton label="Lepas pilihan" tooltip="Lepas pilihan (Esc, ] sembunyikan)" variant="ghost" size="sm" icon={<X aria-hidden="true" className="size-4 shrink-0" />} onClick={() => select([])} />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-4"><SelectionInspector ctx={ctx} /></div>
    </section>,
    inspectorHost,
  ) : null

  const rowEl = (
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="md"
            label="Selesai"
            width={topHost ? undefined : '100%'}
            icon={<Check aria-hidden="true" className="size-4 shrink-0" />}
            onClick={() => setEditing(false)}
          />
          <div ref={menuWrapRef} className="relative">
            <button
              ref={menuBtnRef}
              type="button"
              aria-label="Opsi sesi edit"
              title="Opsi sesi edit"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((v) => !v)}
              className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-ctl border border-(--color-border-strong) bg-(--color-bg) text-(--color-fg) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:size-11"
            >
              <MoreVertical aria-hidden="true" className="size-4 shrink-0" />
            </button>
            {menuOpen && (
              <div
                role="menu"
                aria-label="Opsi sesi edit"
                className="enter absolute top-full right-0 z-30 mt-2 w-60 rounded-card border border-(--color-border) bg-(--color-bg) p-1 shadow-float"
              >
                <button
                  type="button"
                  role="menuitem"
                  disabled={!past}
                  onClick={startUndoAll}
                  className="flex w-full cursor-pointer items-start gap-2 rounded-ctl px-3 py-2 text-left text-caption text-(--color-error) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-error) focus-visible:outline-2 focus-visible:outline-(--color-accent) disabled:cursor-default disabled:opacity-45 pointer-coarse:min-h-11"
                >
                  <RotateCcw aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-title">Urungkan semua</span>
                    <span className="block text-micro text-(--color-muted)">
                      {past ? 'Kembalikan seluruh edit sesi ini; edit kolaborator tetap.' : 'Belum ada perubahan di sesi ini.'}
                    </span>
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
  )
  const belowEl = (
    <>
        <InlineConfirm
          open={confirmUndoAll && past}
          onOpenChange={setConfirmUndoAll}
          question="Urungkan semua perubahanmu?"
          body="Semua perubahan yang kamu buat di sesi ini akan dikembalikan. Perubahan kolaborator lain tidak ikut terhapus."
          confirmText="Urungkan semua"
          danger
          size="sm"
          className="mt-2 w-full"
          onConfirm={() => {
            undoAll()
            setEditing(false)
          }}
          onCancel={() => menuBtnRef.current?.focus()}
        />
        {peers.length > 0 && (
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            {peers.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={following === p.id}
                className={cx(
                  'inline-flex cursor-pointer items-center gap-1 rounded-ctl border px-3 py-0.5 text-caption font-title transition-opacity duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) pointer-coarse:min-h-11',
                  following === p.id
                    ? 'border-(--color-accent) ring-2 ring-(--color-accent) ring-offset-2 ring-offset-(--color-bg)'
                    : 'border-transparent opacity-90 hover:opacity-100',
                )}
                style={{ background: p.user.color, color: textOn(p.user.color) }}
                title={following === p.id ? 'Berhenti menonton' : `Tonton ${p.user.name}: kamera mengikuti dia`}
                onClick={() => follow(following === p.id ? null : p.id)}
              >
                {following === p.id && <Eye aria-hidden="true" className="size-4 shrink-0" />}
                <span>{p.user.name}</span>
              </button>
            ))}
          </div>
        )}
    </>
  )
  const topPortal = topHost ? createPortal(
    <div className="pointer-events-auto relative flex items-center gap-3">
        <span
          role="status"
          className={cx('flex items-center gap-2 text-caption font-title whitespace-nowrap', syncState.textCls)}
          title={syncState.title}
        >
          <span aria-hidden="true" className={cx('size-2 rounded-full', syncState.dotCls)} />
          <span className="max-[1100px]:sr-only">{syncState.label}</span>
        </span>
      {rowEl}
      <div className="absolute top-full right-0 mt-2 w-80 empty:hidden">{belowEl}</div>
    </div>,
    topHost,
  ) : null

  return (
    <aside aria-label="Panel editor peta" className="flex min-h-0 flex-1 flex-col bg-transparent text-(--color-fg)">
      {topPortal}
      {inspectorPortal}
      <div className="flex-none border-b border-(--color-border) px-4 pt-4 pb-3">
        <div className="mb-3 flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-ctl bg-(--color-surface-2) text-(--color-fg)">
            <PencilRuler aria-hidden="true" className="size-4 shrink-0" />
          </span>
          <h1 className="text-title font-title whitespace-nowrap text-(--color-fg)">Editor peta</h1>
          <span className="ml-auto flex items-center gap-2">
            {!topHost && <span role="status" className={cx('flex items-center gap-2 text-caption font-title whitespace-nowrap', syncState.textCls)} title={syncState.title}><span aria-hidden="true" className={cx('size-2 rounded-full', syncState.dotCls)} />{syncState.label}</span>}
            {onCollapse && (
              // Tombol sembunyi disembunyikan di layar sempit lewat pembungkus: IconButton Astryx tidak menerima className
              <span className="max-[700px]:hidden">
                <IconButton
                  label="Sembunyikan panel"
                  tooltip="Sembunyikan panel ([ atau Ctrl+\)"
                  variant="ghost"
                  size="sm"
                  icon={<PanelLeftClose aria-hidden="true" className="size-4 shrink-0" />}
                  onClick={onCollapse}
                />
              </span>
            )}
          </span>
        </div>
        {!topHost && (
          <>
            {rowEl}
            {belowEl}
          </>
        )}
        {ed.mode !== 'building' && (
          <TabList
            role="tablist"
            aria-label="Tab editor"
            value={tabActive ? tab : ''}
            onChange={(id) => { setTab(id as typeof tab); setShowData(false); ed.setHelp(false); if (hasSelection) setDismissedSelKey(selKey) }}
            layout="fill"
            size="sm"
            className="mt-3"
          >
            <Tab value="struktur" label="Struktur" panelId="editor-panel-panel-struktur" icon={<Layers className="size-4 shrink-0" aria-hidden="true" />} />
            <Tab value="alat" label="Alat" panelId="editor-panel-panel-alat" icon={<SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />} />
            <Tab value="daftar" label="Cari" panelId="editor-panel-panel-daftar" icon={<Search className="size-4 shrink-0" aria-hidden="true" />} />
            <Tab
              value="periksa"
              label="Periksa"
              panelId="editor-panel-panel-periksa"
              icon={<ShieldCheck className="size-4 shrink-0" aria-hidden="true" />}
              endContent={issues.length > 0 ? (
                <span className={cx('min-w-4 rounded-full px-1 text-center text-micro leading-4 text-(--color-on-fill) tabular-nums', issues.some((x) => x.sev === 'err') ? 'bg-(--color-error-fill)' : 'bg-(--color-warning-fill)')}>
                  {issues.length}
                </span>
              ) : undefined}
            />
          </TabList>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {ed.help ? (
          <HelpPanel onClose={() => ed.setHelp(false)} />
        ) : showData ? (
          <DataPanel ctx={ctx} />
        ) : ed.mode === 'building' ? (
          <>
            <BuildingSection ctx={ctx} />
            <h3 className={h3}>Putar &amp; balik</h3>
            <RotateFlip title="Putar denah gedung (seluruh lantai ikut) mengelilingi titik tengah" />
            <p className={hint}>Mode gedung: seret titik bulat = bentuk, kotak aksen = ukuran, lingkaran tengah = geser (seluruh lantai ikut). Klik gedung lain untuk memilihnya. Ukuran/bentuk tidak boleh lebih kecil dari isi gedung. Zoom jauh menampilkan gedung, zoom dekat menampilkan lantai.</p>
          </>
        ) : inlineInspector ? (
          <>
            <div className="mb-2 flex items-center justify-between gap-2 border-b border-(--color-border) pb-2">
              <Button variant="ghost" size="sm" label="Tab" icon={<ArrowLeft aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setDismissedSelKey(selKey)} />
              <Button variant="ghost" size="sm" label="Lepas" tooltip="Lepas pilihan (Esc)" icon={<X aria-hidden="true" className="size-4 shrink-0" />} onClick={() => select([])} />
            </div>
            <SelectionInspector ctx={ctx} />
          </>
        ) : (
          <>
            {hasSelection && !inspectorHost && (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-card border border-(--color-accent)/35 bg-(--color-surface-accent) px-3 py-2 text-caption text-(--color-fg)">
                <span className="min-w-0 truncate">Terpilih: <strong className="font-title">{selSummary}</strong></span>
                <Button
                  variant="ghost"
                  size="sm"
                  label="Properti"
                  endContent={<ArrowRight aria-hidden="true" className="size-4 shrink-0" />}
                  onClick={() => setDismissedSelKey('')}
                />
              </div>
            )}
            {!hasSelection && !draft.length && tab === 'struktur' && (
              <p className={cx(hint, 'mb-3 rounded-card border border-dashed border-(--color-border-strong) bg-(--color-surface) px-3 py-3')}>Klik ruangan, tangga, pintu, kabel, atau perangkat di peta untuk mengubahnya. Gambar baru lewat toolbar di atas peta (B kotak, P poligon, T tangga · ? = bantuan).</p>
            )}
            <TabPanel id="struktur" value={tab} idPrefix="editor-panel"><StructureTab ctx={ctx} /></TabPanel>
            <TabPanel id="alat" value={tab} idPrefix="editor-panel"><ToolsTab ctx={ctx} /></TabPanel>
            <TabPanel id="periksa" value={tab} idPrefix="editor-panel"><CheckTab ctx={ctx} /></TabPanel>
            <TabPanel id="daftar" value={tab} idPrefix="editor-panel"><ListTab ctx={ctx} /></TabPanel>
          </>
        )}
      </div>

      <div className="flex-none border-t border-(--color-border) bg-(--color-surface) px-4 py-3">
        <div className="flex items-center gap-2" title="Nama akunmu: terlihat oleh editor lain dan tercatat di riwayat">
          <span
            aria-hidden="true"
            className="flex size-6 flex-none items-center justify-center rounded-full text-micro font-title"
            style={{ background: me.color, color: textOn(me.color) }}
          >
            {(myName.trim()[0] ?? '?').toUpperCase()}
          </span>
          <span className="min-w-0 flex-1 truncate text-caption font-title text-(--color-fg)">{myName}</span>
          <ToggleButton
            label="Data & riwayat"
            size="sm"
            isPressed={showData && !ed.help}
            icon={<Database aria-hidden="true" className="size-4 shrink-0" />}
            onPressedChange={() => {
              if (ed.help) { ed.setHelp(false); setShowData(true) }
              else setShowData((v) => !v)
            }}
          >
            Data &amp; riwayat
          </ToggleButton>
          <ToggleButton
            label="Bantuan & pintasan"
            tooltip="Bantuan & pintasan (?)"
            size="sm"
            isIconOnly
            isPressed={ed.help}
            icon={<CircleHelp aria-hidden="true" className="size-4 shrink-0" />}
            onPressedChange={() => {
              if (!ed.help) setShowData(false)
              ed.setHelp(!ed.help)
            }}
          />
        </div>
      </div>
    </aside>
  )
}
