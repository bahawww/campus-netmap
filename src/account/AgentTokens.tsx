// Akun saya → Token akses agen: buat dan cabut token pribadi untuk agen (mis. Claude) yang membaca/menyunting peta lewat MCP (/mcp, lihat docs/mcp.md).
// Token mentah hanya tampil sekali setelah dibuat; server hanya menyimpan hash-nya.
import { useCallback, useEffect, useState } from 'react'
import { Badge, Button, CheckboxInput, Notice, Selector, TextInput } from '../ui'
import { Copy } from '../icons'
import { authed } from '../live'
import { toast } from '../toast'
import { dateTime } from '../format'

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
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-body text-fg">Token akses agen</span>
          <span className="text-caption text-muted">
            {list === null ? 'Memuat token…' : list.length ? `${list.length} token aktif${used ? `, terakhir dipakai ${date(used.last_used!)} oleh ${used.name}` : ''}.` : 'Untuk aplikasi atau asisten otomatis yang membaca atau mengubah peta atas nama Anda.'}
          </span>
        </span>
        <Button size="sm" variant="secondary" label={open ? 'Tutup' : 'Kelola'} className="coarse:min-h-11" aria-expanded={open} onClick={() => setOpen((v) => !v)} />
      </div>
      {open && <>
      {fresh && (
        <Notice
          status="success"
          title={`Token ${fresh.name} dibuat. Salin sekarang: token ini tidak akan ditampilkan lagi.`}
          description={<code className="min-w-0 break-all rounded-chip border border-hairline bg-surface px-2 py-1 font-mono text-fg text-caption">{fresh.token}</code>}
          action={<Button size="sm" variant="secondary" label="Salin" className="coarse:min-h-11" icon={<Copy aria-hidden="true" />} onClick={() => void copy(fresh.token)} />}
        />
      )}

      {list && list.length > 0 && (
        <ul className="nm-divide-rule flex flex-col">
          {list.map((tk) => (
            <li key={tk.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <span className="flex min-w-0 grow shrink basis-64 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-fg text-body">
                  <span className="min-w-0 wrap-anywhere">{tk.name}</span>
                  <span className="inline-flex shrink-0"><Badge variant="neutral" label={tk.scope === 'write' ? 'Baca dan tulis' : 'Baca saja'} /></span>
                </span>
                <span className="text-caption text-muted min-w-0 wrap-anywhere">
                  <span className="font-mono">{tk.prefix}…</span> · dibuat {date(tk.created)} · {tk.expires ? `berlaku sampai ${date(tk.expires)}` : 'tanpa batas'} · {tk.last_used ? `terakhir dipakai ${date(tk.last_used)}` : 'belum dipakai'}
                </span>
              </span>
              {confirm === tk.id ? (
                <span role="group" aria-label={`Cabut token ${tk.name}?`} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setConfirm(null) } }} className="flex flex-wrap gap-2">
                  <Button size="sm" variant="destructive" label="Yakin cabut?" className="coarse:min-h-11" onClick={() => void revoke(tk)} />
                  <Button size="sm" variant="ghost" label="Batal" className="coarse:min-h-11" onClick={() => setConfirm(null)} />
                </span>
              ) : (
                <Button size="sm" variant="secondary" label="Cabut" className="coarse:min-h-11" onClick={() => void revoke(tk)} />
              )}
            </li>
          ))}
        </ul>
      )}
      {list && list.length === 0 && !fresh && <p className="text-caption text-muted">Belum ada token aktif.</p>}

      <span className="flex flex-wrap items-end gap-3">
        {/* Tanpa deskripsi: label 'Nama token' dan 'Masa berlaku' segaris; batas panjang muncul sebagai galat bila dilampaui */}
        <span className="basis-full min-w-0 sm:basis-60"><TextInput size="sm" label="Nama token" placeholder="mis. Asisten di laptop" value={name} onChange={setName} onEnter={() => void create()} width="100%" status={nameErr ? { type: 'error', message: nameErr } : undefined} /></span>
        <Selector size="sm" label="Masa berlaku" variant="input" width={140} value={days} onChange={(v) => setDays(String(v))} options={DAYS} />
        {/* Sekunder: aksi utama halaman Akun tetap satu (form ganti kata sandi bisa terbuka bersamaan) */}
        <Button size="sm" variant="secondary" label="Buat token" className="coarse:min-h-11" isDisabled={!name.trim() || !!nameErr || busy} onClick={() => void create()} />
      </span>
      {viewer
        ? <p className="text-caption text-muted">Peran viewer: token hanya bisa membaca peta.</p>
        : <CheckboxInput label="Baca saja (agen tidak bisa menyunting peta)" value={readOnly} onChange={setReadOnly} />}
      </>}
    </div>
  )
}
