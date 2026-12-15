// Akun saya → Token akses agen: buat dan cabut token pribadi untuk agen (mis. Claude) yang membaca/menyunting peta lewat MCP (/mcp, lihat docs/mcp.md).
// Token mentah hanya tampil sekali setelah dibuat; server hanya menyimpan hash-nya.
import { useCallback, useEffect, useState } from 'react'
import * as stylex from '@stylexjs/stylex'
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Selector } from '@astryxdesign/core/Selector'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Copy } from '../icons'
import { authed } from '../live'
import { toast } from '../toast'
import { dateTime } from '../format'
import { bp, c, r } from '../styles/app.stylex'
import { t, withClass } from '../styles/ui'

interface Token { id: number; name: string; prefix: string; scope: 'read' | 'write'; created: number; expires: number | null; last_used: number | null }
const DAYS = [{ value: '30', label: '30 hari' }, { value: '90', label: '90 hari' }, { value: '365', label: '1 tahun' }, { value: 'none', label: 'Tanpa batas' }]
const date = (t: number) => dateTime(t, { day: 'numeric', month: 'short', year: 'numeric' })
const NAME_MAX = 60 // batas server (POST /api/account/tokens)
const CONFIRM_MS = 5000 // konfirmasi cabut kembali ke Cabut bila dibiarkan

export function AgentTokens({ viewer }: { viewer: boolean }) {
  const [list, setList] = useState<Token[] | null>(null)
  const [name, setName] = useState('')
  const [days, setDays] = useState('90')
  const [readOnly, setReadOnly] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState<{ name: string; token: string } | null>(null)
  const [confirm, setConfirm] = useState<number | null>(null)
  const [open, setOpen] = useState(false) // ringkasan dulu; daftar dan form baru tampil lewat Kelola

  // Konfirmasi cabut tidak menunggu selamanya: klik nyasar berikutnya tidak boleh mencabut
  useEffect(() => {
    if (confirm === null) return
    const id = setTimeout(() => setConfirm(null), CONFIRM_MS)
    return () => clearTimeout(id)
  }, [confirm])
  const nameErr = name.trim().length > NAME_MAX ? `Maksimal ${NAME_MAX} karakter. Sekarang ${name.trim().length} karakter.` : undefined

  const load = useCallback(async () => {
    try {
      const r = authed(await fetch('/api/account/tokens'))
      setList(r.ok ? ((await r.json()) as Token[]) : [])
    } catch { setList([]) }
  }, [])
  useEffect(() => { void load() }, [load])

  const create = async () => {
    if (!name.trim() || nameErr) return
    setBusy(true)
    try {
      const r = authed(await fetch('/api/account/tokens', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: name.trim(), days: days === 'none' ? null : Number(days), readOnly }) }))
      const res = (await r.json()) as { ok: boolean; message?: string; token?: string; name?: string }
      if (!res.ok || !res.token) return void toast.error(res.message ?? `Gagal membuat token (${r.status})`)
      setFresh({ name: res.name ?? name.trim(), token: res.token })
      setName('')
      void load()
    } catch { toast.error('Gagal menghubungi server') } finally { setBusy(false) }
  }

  const revoke = async (t: Token) => {
    if (confirm !== t.id) return setConfirm(t.id) // klik kedua = cabut
    setConfirm(null)
    try {
      const r = authed(await fetch(`/api/account/tokens/${t.id}`, { method: 'DELETE' }))
      if (!r.ok) return void toast.error(`Gagal mencabut token (${r.status})`)
      toast.success(`Token ${t.name} dicabut`)
      if (fresh?.name === t.name) setFresh(null)
      void load()
    } catch { toast.error('Gagal menghubungi server') }
  }

  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); toast.success('Token disalin') } catch { toast.error('Gagal menyalin. Salin manual dari kotak di atas.') }
  }

  const used = list?.filter((t) => t.last_used).sort((a, b) => b.last_used! - a.last_used!)[0]
  return (
    <div {...stylex.props(st.root)}>
      <div {...stylex.props(st.head)}>
        <span {...stylex.props(st.grow)}>
          <span {...stylex.props(t.body, st.fg)}>Token akses agen</span>
          <span {...stylex.props(t.caption, st.muted)}>
            {list === null ? 'Memuat token…' : list.length ? `${list.length} token aktif${used ? `, terakhir dipakai ${date(used.last_used!)} oleh ${used.name}` : ''}.` : 'Untuk aplikasi atau asisten otomatis yang membaca atau mengubah peta atas nama Anda.'}
          </span>
        </span>
        <Button variant="secondary" label={open ? 'Tutup' : 'Kelola'} xstyle={st.hit} aria-expanded={open} onClick={() => setOpen((v) => !v)} />
      </div>
      {open && <>
      {fresh && (
        <Banner
          status="success"
          title={`Token ${fresh.name} dibuat. Salin sekarang: token ini tidak akan ditampilkan lagi.`}
          description={
            <span {...stylex.props(st.fresh)}>
              <code {...stylex.props(st.code, t.caption)}>{fresh.token}</code>
              <Button variant="secondary" label="Salin" xstyle={st.hit} icon={<Copy aria-hidden="true" />} onClick={() => void copy(fresh.token)} />
            </span>
          }
        />
      )}

      {list && list.length > 0 && (
        <ul {...withClass('nm-divide-rule', stylex.props(st.list))}>
          {list.map((tk) => (
            <li key={tk.id} {...stylex.props(st.item)}>
              <span {...stylex.props(st.grow, st.itemText)}>
                <span {...stylex.props(st.name, t.body)}>
                  <span {...stylex.props(st.wrap)}>{tk.name}</span>
                  <span {...stylex.props(st.badge)}><Badge variant="neutral" label={tk.scope === 'write' ? 'Baca dan tulis' : 'Baca saja'} /></span>
                </span>
                <span {...stylex.props(t.caption, st.muted, st.wrap)}>
                  <span {...stylex.props(st.mono)}>{tk.prefix}…</span> · dibuat {date(tk.created)} · {tk.expires ? `berlaku sampai ${date(tk.expires)}` : 'tanpa batas'} · {tk.last_used ? `terakhir dipakai ${date(tk.last_used)}` : 'belum dipakai'}
                </span>
              </span>
              {confirm === tk.id ? (
                <span role="group" aria-label={`Cabut token ${tk.name}?`} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setConfirm(null) } }} {...stylex.props(st.actions)}>
                  <Button variant="destructive" label="Yakin cabut?" xstyle={st.hit} onClick={() => void revoke(tk)} />
                  <Button variant="ghost" label="Batal" xstyle={st.hit} onClick={() => setConfirm(null)} />
                </span>
              ) : (
                <Button variant="secondary" label="Cabut" xstyle={st.hit} onClick={() => void revoke(tk)} />
              )}
            </li>
          ))}
        </ul>
      )}
      {list && list.length === 0 && !fresh && <p {...stylex.props(t.caption, st.muted)}>Belum ada token aktif.</p>}

      <span {...stylex.props(st.form)}>
        {/* Tanpa deskripsi: label 'Nama token' dan 'Masa berlaku' segaris; batas panjang muncul sebagai galat bila dilampaui */}
        <span {...stylex.props(st.nameBox)}><TextInput label="Nama token" placeholder="mis. Asisten di laptop" value={name} onChange={setName} onEnter={() => void create()} width="100%" status={nameErr ? { type: 'error', message: nameErr } : undefined} /></span>
        <Selector label="Masa berlaku" variant="input" width={140} value={days} onChange={(v) => setDays(String(v))} options={DAYS} />
        {/* Sekunder: aksi utama halaman Akun tetap satu (form ganti kata sandi bisa terbuka bersamaan) */}
        <Button variant="secondary" label="Buat token" xstyle={st.hit} isDisabled={!name.trim() || !!nameErr || busy} onClick={() => void create()} />
      </span>
      {viewer
        ? <p {...stylex.props(t.caption, st.muted)}>Peran viewer: token hanya bisa membaca peta.</p>
        : <CheckboxInput label="Baca saja (agen tidak bisa menyunting peta)" value={readOnly} onChange={setReadOnly} />}
      </>}
    </div>
  )
}

const st = stylex.create({
  root: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '1rem' },
  hit: { minHeight: { default: null, [bp.coarse]: '2.75rem' } },
  head: { display: 'flex', alignItems: 'center', gap: '0.75rem' },
  grow: { display: 'flex', minWidth: 0, flex: 1, flexDirection: 'column', gap: '0.25rem' }, // sama dengan Row akun (labelCol)
  nameBox: { flexBasis: { default: '100%', [bp.sm]: '15rem' }, minWidth: 0 },
  fg: { color: c.fg },
  muted: { color: c.muted },
  mono: { fontFamily: 'var(--font-mono)' },
  fresh: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' },
  code: { minWidth: 0, wordBreak: 'break-all', borderRadius: r.chip, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.surface, paddingInline: '0.5rem', paddingBlock: '0.25rem', fontFamily: 'var(--font-mono)', color: c.fg },
  list: { display: 'flex', flexDirection: 'column' },
  // Lebar dasar 16rem: di ponsel tombol Cabut turun ke bawah teks, nama dan lencana tidak terpotong
  item: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.75rem', rowGap: '0.5rem', paddingBlock: '0.75rem' },
  itemText: { flex: '1 1 16rem', gap: '0.25rem' },
  name: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.5rem', rowGap: '0.25rem', color: c.fg },
  wrap: { minWidth: 0, overflowWrap: 'anywhere' },
  badge: { display: 'inline-flex', flexShrink: 0 },
  actions: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' },
  form: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: '0.75rem' },
})
