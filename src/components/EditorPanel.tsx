import { follow, me, undoAll } from '../collab'
import { btn, textOn, cx, err, h3, hint } from '../ui'
import { ArrowLeft, Check, Database, Layers, PanelLeftClose, PencilRuler, RotateCcw, Search, ShieldCheck, SlidersHorizontal, X } from 'lucide-react'
import { confirmDialog } from './ui/ConfirmDialog'
import { Tabs, TabPanel } from './ui/Tabs'
import { useEditorCtx } from './editor/ctx'
import BuildingSection from './editor/BuildingSection'
import DataPanel from './editor/DataPanel'
import SelectionInspector from './editor/SelectionInspector'
import StructureTab from './editor/StructureTab'
import ToolsTab from './editor/ToolsTab'
import CheckTab from './editor/CheckTab'
import ListTab from './editor/ListTab'
import { RotateFlip } from './editor/shared'

// Cangkang panel editor: header, tab, dan kaki. Isi tiap tab ada di ./editor/*; state & turunan data bersama di ./editor/ctx.
export default function EditorPanel({ onCollapse }: { onCollapse?: () => void }) {
  const ctx = useEditorCtx()
  if (!ctx) return null
  const { ed, select, setEditing, draft, past, sync, peers, following, myName, tab, setTab, setDismissedSelKey, showData, setShowData, issues, hasSelection, selKey, showInspector, selSummary } = ctx
  const tabActive = !showInspector && !showData

  return (
    <aside aria-label="Panel editor peta" className="flex min-h-0 flex-1 flex-col bg-white text-slate-800">
      <div className="flex-none border-b border-slate-200 px-3.5 pt-3 pb-2.5">
        <div className="mb-2.5 flex items-center gap-2">
          <span className="flex size-7 items-center justify-center rounded-lg bg-(--color-surface-2) text-(--color-fg)"><PencilRuler className="size-4" /></span>
          <h1 className="whitespace-nowrap text-base font-semibold tracking-tight text-slate-900">Editor peta</h1>
          <span className={cx('ml-auto flex items-center gap-1.5 text-xs font-medium whitespace-nowrap', sync === 'online' ? 'text-(--color-success)' : sync === 'connecting' ? 'text-slate-500' : 'text-(--color-error)')} title={sync === 'online' ? 'Perubahan langsung dikirim ke semua orang yang membuka peta ini dan disimpan otomatis di server' : sync === 'connecting' ? 'Menyambung ke server…' : 'Offline: perubahan tersimpan di browser dan dikirim saat tersambung lagi'}>
            <span className={cx('size-2 rounded-full', sync === 'online' ? 'bg-emerald-500 shadow-[0_0_0_3px_rgb(16_185_129/0.2)]' : sync === 'connecting' ? 'animate-pulse bg-slate-400' : 'bg-red-500')} />
            {sync === 'online' ? 'Tersimpan' : sync === 'connecting' ? 'Menyambung' : 'Offline'}
          </span>
          {onCollapse && (
            <button type="button" className={cx(btn('ghost', 'sm'), 'size-7 flex-none px-0 max-[700px]:hidden')} title="Sembunyikan panel (Ctrl+\)" aria-label="Sembunyikan panel" onClick={onCollapse}>
              <PanelLeftClose className="size-4" />
            </button>
          )}
        </div>
        <div className="flex gap-1.5">
          <button className={cx(btn('primary'), 'flex-1')} onClick={() => setEditing(false)}><Check className="size-4" /> Selesai</button>
          <button className={btn('danger')} disabled={!past} title="Urungkan semua perubahan yang kamu buat di sesi ini (perubahan orang lain tetap)" onClick={async () => {
            if (await confirmDialog({ title: 'Urungkan semua perubahanmu?', body: 'Semua perubahan yang kamu buat sejak membuka peta ini diurungkan. Perubahan orang lain tidak ikut.', danger: true, confirmText: 'Urungkan semua' })) { undoAll(); setEditing(false) }
          }}><RotateCcw className="size-4" /> Batal edit</button>
        </div>
        {peers.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{peers.map((p) => <button key={p.id} className={cx('cursor-pointer rounded-full border-2 px-2.5 py-0.5 text-xs font-medium', following === p.id ? 'border-slate-900 shadow-[0_0_0_2px_#fff,0_0_0_4px_#0f172a]' : 'border-transparent')} style={{ background: p.user.color, color: textOn(p.user.color) }} title={following === p.id ? 'Berhenti menonton' : `Tonton ${p.user.name}: kamera mengikuti dia`} onClick={() => follow(following === p.id ? null : p.id)}>{following === p.id ? '👁 ' : ''}{p.user.name}</button>)}</div>}
        {ed.notice && <p className={cx(err, 'mt-2')}>{ed.notice}</p>}
        {ed.mode !== 'building' && (
          <Tabs
            idPrefix="editor-panel"
            variant="track"
            layout="stack"
            label="Tab editor"
            value={tabActive ? tab : null}
            onChange={(id) => { setTab(id); setShowData(false); if (hasSelection) setDismissedSelKey(selKey) }}
            className="mt-2.5"
            items={[
              { id: 'struktur', label: 'Struktur', icon: <Layers className="size-4" aria-hidden="true" /> },
              { id: 'alat', label: 'Alat', icon: <SlidersHorizontal className="size-4" aria-hidden="true" /> },
              { id: 'daftar', label: 'Cari', icon: <Search className="size-4" aria-hidden="true" /> },
              {
                id: 'periksa',
                label: 'Periksa',
                icon: <ShieldCheck className="size-4" aria-hidden="true" />,
                badge: issues.length > 0 ? (
                  <span className={cx('absolute top-0.5 right-1 min-w-4 rounded-full px-1 text-center text-micro leading-4 font-figure text-(--color-on-fill) tabular-nums', issues.some((x) => x.sev === 'err') ? 'bg-(--color-error-fill)' : 'bg-(--color-warning-fill)')}>
                    {issues.length}
                  </span>
                ) : undefined,
              },
            ]}
          />
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
      {showData ? (
        <DataPanel ctx={ctx} />
      ) : ed.mode === 'building' ? (
        <>
          <BuildingSection ctx={ctx} />
          <h3 className={h3}>Putar & balik</h3>
          <RotateFlip title="Putar denah gedung (seluruh lantai ikut) mengelilingi titik tengah" />
          <p className={hint}>Mode gedung: seret titik bulat = bentuk, kotak biru = ukuran, lingkaran tengah = geser (seluruh lantai ikut). Klik gedung lain untuk memilihnya. Ukuran/bentuk tidak boleh lebih kecil dari isi gedung. Zoom jauh menampilkan gedung, zoom dekat menampilkan lantai.</p>
        </>
      ) : showInspector ? (
        <>
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <button type="button" className={cx(btn('ghost', 'sm'), '-ml-1.5 px-2 text-slate-700')} onClick={() => setDismissedSelKey(selKey)}>
              <ArrowLeft className="size-3.5" /> Tab
            </button>
            <button type="button" className={cx(btn('ghost', 'sm'), 'px-2 text-slate-500')} title="Lepas pilihan (Esc)" onClick={() => select([])}>
              <X className="size-3.5" /> Lepas
            </button>
          </div>
      <SelectionInspector ctx={ctx} />

        </>
      ) : (
        <>
          {hasSelection && (
            <div className="mb-2.5 flex items-center justify-between gap-2 rounded-lg border border-primary-200 bg-primary-50/70 px-2.5 py-1.5 text-xs text-primary-900">
              <span className="min-w-0 truncate">Terpilih: <b>{selSummary}</b></span>
              <button type="button" className={cx(btn('ghost', 'sm'), 'h-auto shrink-0 px-1.5 py-0.5 font-semibold text-(--color-accent) hover:bg-primary-100')} onClick={() => setDismissedSelKey('')}>
                Properti →
              </button>
            </div>
          )}
          {!hasSelection && !draft.length && tab === 'struktur' && (
            <p className={cx(hint, 'mb-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5')}>Klik ruangan, tangga, pintu, kabel, atau perangkat di peta untuk mengubahnya. Gambar baru lewat toolbar di atas peta (B kotak, P poligon, T tangga · ? = bantuan).</p>
          )}
          <TabPanel id="struktur" value={tab} idPrefix="editor-panel"><StructureTab ctx={ctx} /></TabPanel>
          <TabPanel id="alat" value={tab} idPrefix="editor-panel"><ToolsTab ctx={ctx} /></TabPanel>
          <TabPanel id="periksa" value={tab} idPrefix="editor-panel"><CheckTab ctx={ctx} /></TabPanel>
          <TabPanel id="daftar" value={tab} idPrefix="editor-panel"><ListTab ctx={ctx} /></TabPanel>
        </>
      )}
      </div>

      <div className="flex-none border-t border-slate-200 bg-slate-50/80 px-3.5 py-2">
        <div className="flex items-center gap-2" title="Nama akunmu: terlihat oleh editor lain dan tercatat di riwayat">
          <span className="flex size-6 flex-none items-center justify-center rounded-full text-[11px] font-bold text-white shadow-xs" style={{ background: me.color }}>{(myName.trim()[0] ?? '?').toUpperCase()}</span>
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">{myName}</span>
          <button type="button" className={btn(showData ? 'on' : 'default', 'sm')} onClick={() => setShowData((v) => !v)}>
            <Database className="size-3.5" /> Data &amp; riwayat
          </button>
        </div>
      </div>
    </aside>
  )
}
