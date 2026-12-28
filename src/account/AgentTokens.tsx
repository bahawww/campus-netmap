// Akun saya → Token akses agen: buat dan cabut token pribadi untuk agen (mis. Claude) yang membaca/menyunting peta lewat MCP (/mcp, lihat docs/mcp.md).
// Token mentah hanya tampil sekali setelah dibuat; server hanya menyimpan hash-nya.
// Mockup Profil: ringkasan "N token aktif" di baris, tombol Buat token membuka dialog, daftar token dalam kotak bergaris radius 12,
// tiap token punya menu ⋯ (Cabut token). Tata letak dipegang pemanggil lewat render prop (desktop: baris kartu; ponsel: lembar bawah).
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Button, CheckboxInput, Dialog, DropdownMenu, FormLayout, IconButton, Notice, Selector, Skeleton, TextInput } from '../ui'
import { Copy, KeyRound, MoreHorizontal, Plus, Trash, X } from '../icons'
import { authed } from '../live'
import { toast } from '../toast'
import { dateTime, time } from '../format'

interface Token { id: number; name: string; prefix: string; scope: 'read' | 'write'; created: number; expires: number | null; last_used: number | null }
const DAYS = [{ value: '30', label: '30 hari' }, { value: '90', label: '90 hari' }, { value: '365', label: '1 tahun' }, { value: 'none', label: 'Tanpa batas' }]
const date = (t: number) => dateTime(t, { day: 'numeric', month: 'short', year: 'numeric' })
// "hari ini 14.52" untuk hari yang sama, selain itu tanggal dan jam
const usedAt = (t: number) => (new Date(t).toDateString() === new Date().toDateString() ? `hari ini ${time(t)}` : dateTime(t))
const NAME_MAX = 60 // batas server (POST /api/account/tokens)
const CONFIRM_MS = 5000 // konfirmasi cabut kembali ke menu bila dibiarkan

/** Bagian yang disusun pemanggil: nilai ringkas, status muat, keterangan, tombol Buat token (dengan dialognya), dan daftar token (null bila kosong). */
export interface TokenParts {
  value: string
  loading: boolean
  desc: string
  create: ReactNode
  list: ReactNode
}

const stacked = (p: TokenParts) => (
  <div className="flex min-w-0 flex-col gap-3">
    <div className="flex items-center gap-3">
      <div className="flex min-w-0 flex-1 flex-col">
        {p.loading ? (
          <div role="status" aria-label="Memuat token" className="flex h-5 items-center">
            <Skeleton width={144} height={16} radius={1} />
            <span className="sr-only">Memuat token…</span>
          </div>
        ) : (
          <span className="text-body font-emphasis text-fg">{p.value}</span>
        )}
        <span className="text-caption text-fg-muted">{p.desc}</span>
      </div>
      {p.create}
    </div>
    {p.list}
  </div>
)

export function AgentTokens({ viewer, children = stacked, createWidth }: { viewer: boolean; children?: (p: TokenParts) => ReactNode; createWidth?: string }) {
  const [list, setList] = useState<Token[] | null>(null)
  const [name, setName] = useState('')
  const [days, setDays] = useState('90')
  const [readOnly, setReadOnly] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState<{ name: string; token: string } | null>(null)
  const [confirm, setConfirm] = useState<number | null>(null)
  const [open, setOpen] = useState(false) // dialog Buat token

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
      setOpen(false)
      void load()
    } catch { toast.error('Gagal menghubungi server') } finally { setBusy(false) }
  }

  const revoke = async (t: Token) => {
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

  const value = list === null ? 'Memuat token…' : list.length ? `${list.length} token aktif` : 'Belum ada token aktif'
  const desc = 'Untuk agen dan skrip yang memakai NetMap atas nama kamu.'

  // Dialog 480 token B: kepala judul 20/28 + keterangan 13, isi jarak 20, kaki bergaris dengan Batal lalu aksi utama
  const create_ = (
    <>
      <Button size="sm" variant="secondary" label="Buat token" icon={<Plus aria-hidden="true" size={createWidth ? 16 : 14} className="shrink-0" />} width={createWidth} onClick={() => setOpen(true)} />
      <Dialog label="Buat token" isOpen={open} onOpenChange={setOpen}>
        <form onSubmit={(e) => { e.preventDefault(); void create() }} className="flex min-h-0 flex-col">
          <div className="flex items-start gap-4 px-6 pt-6">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <h2 className="m-0 text-heading font-emphasis text-fg">Buat token</h2>
              <p className="m-0 text-caption text-fg-muted">Token tampil sekali setelah dibuat. Simpan di agen atau skrip yang memakainya.</p>
            </div>
            <IconButton size="sm" variant="ghost" label="Tutup" icon={<X aria-hidden="true" size={16} className="shrink-0" />} onClick={() => setOpen(false)} />
          </div>
          <FormLayout className="gap-5 p-6">
            <TextInput size="md" label="Nama token" placeholder="mis. Asisten di laptop" value={name} onChange={setName} width="100%" status={nameErr ? { type: 'error', message: nameErr } : undefined} />
            <Selector size="md" label="Masa berlaku" variant="input" width="100%" value={days} onChange={(v) => setDays(String(v))} options={DAYS} />
            {viewer
              ? <p className="m-0 text-caption text-fg-muted">Peran viewer: token hanya bisa membaca peta.</p>
              : <CheckboxInput label="Baca saja (agen tidak bisa menyunting peta)" value={readOnly} onChange={setReadOnly} />}
          </FormLayout>
          <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
            <Button size="md" variant="secondary" label="Batal" onClick={() => setOpen(false)} />
            <Button type="submit" size="md" variant="primary" label="Buat" isLoading={busy} isDisabled={!name.trim() || !!nameErr} />
          </div>
        </form>
      </Dialog>
    </>
  )

  // Kotak daftar radius 12 bergaris: ikon 16, nama 14/500, meta 12 abu (prefiks · cakupan · terakhir dipakai), menu ⋯ di kanan
  const listEl = fresh || (list && list.length > 0) ? (
    <div className="flex min-w-0 flex-col gap-3">
      {fresh && (
        <Notice
          status="success"
          title={`Token ${fresh.name} dibuat. Salin sekarang: token ini tidak akan ditampilkan lagi.`}
          description={<code className="min-w-0 break-all rounded-badge border border-line bg-surface px-2 py-1 text-caption text-fg tabular-nums slashed-zero">{fresh.token}</code>}
          action={<Button size="sm" variant="secondary" label="Salin" icon={<Copy aria-hidden="true" size={16} className="shrink-0" />} onClick={() => void copy(fresh.token)} />}
        />
      )}
      {list && list.length > 0 && (
        <ul className="m-0 flex list-none flex-col rounded-panel border border-line p-0">
          {list.map((tk) => (
            <li key={tk.id} className="flex min-h-14 items-center gap-3 border-t border-line py-2 ps-4 pe-3 first:border-t-0">
              <KeyRound aria-hidden="true" size={16} className="shrink-0 text-fg-muted" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="min-w-0 text-body font-emphasis wrap-anywhere text-fg">{tk.name}</span>
                <span className="min-w-0 text-caption wrap-anywhere text-fg-muted">
                  <span className="tabular-nums slashed-zero">{tk.prefix}…</span>
                  {", "}{tk.scope === 'write' ? 'baca dan tulis' : 'baca saja'}
                  {", "}{tk.last_used ? `dipakai ${usedAt(tk.last_used)}` : 'belum dipakai'}
                  {tk.expires ? `, berlaku sampai ${date(tk.expires)}` : ''}
                </span>
              </span>
              {confirm === tk.id ? (
                <span role="group" aria-label={`Cabut token ${tk.name}?`} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setConfirm(null) } }} className="flex shrink-0 gap-2">
                  <Button size="sm" variant="destructive" label="Yakin cabut?" holdToConfirm onClick={() => void revoke(tk)} />
                  <Button size="sm" variant="ghost" label="Batal" onClick={() => setConfirm(null)} />
                </span>
              ) : (
                <DropdownMenu
                  alignment="end"
                  button={{ size: 'sm', variant: 'ghost', label: `Aksi token ${tk.name}` }}
                  trigger={<IconButton size="sm" variant="ghost" label={`Aksi token ${tk.name}`} icon={<MoreHorizontal aria-hidden="true" size={16} className="shrink-0" />} />}
                  items={[{ id: 'cabut', label: 'Cabut token', icon: <Trash aria-hidden="true" size={16} className="shrink-0" />, isDanger: true, onClick: () => setConfirm(tk.id) }]}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  ) : null

  return <>{children({ value, loading: list === null, desc, create: create_, list: listEl })}</>
}
