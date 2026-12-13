// Akun saya → Token akses agen: buat dan cabut token pribadi untuk agen (mis. Claude) yang membaca/menyunting peta lewat MCP (/mcp, lihat docs/mcp.md).
// Token mentah hanya tampil sekali setelah dibuat; server hanya menyimpan hash-nya.
import { useCallback, useEffect, useState } from 'react'
import { Badge } from '@astryxdesign/core/Badge'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { Selector } from '@astryxdesign/core/Selector'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Copy } from '../icons'
import { authed } from '../live'
import { toast } from '../toast'

interface Token { id: number; name: string; prefix: string; scope: 'read' | 'write'; created: number; expires: number | null; last_used: number | null }
const DAYS = [{ value: '30', label: '30 hari' }, { value: '90', label: '90 hari' }, { value: '365', label: '1 tahun' }, { value: 'none', label: 'Tanpa batas' }]
const date = (t: number) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

export function AgentTokens({ viewer }: { viewer: boolean }) {
  const [list, setList] = useState<Token[] | null>(null)
  const [name, setName] = useState('')
  const [days, setDays] = useState('90')
  const [readOnly, setReadOnly] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fresh, setFresh] = useState<{ name: string; token: string } | null>(null)
  const [confirm, setConfirm] = useState<number | null>(null)
  const [open, setOpen] = useState(false) // ringkasan dulu; daftar dan form baru tampil lewat Kelola

  const load = useCallback(async () => {
    try {
      const r = authed(await fetch('/api/account/tokens'))
      setList(r.ok ? ((await r.json()) as Token[]) : [])
    } catch { setList([]) }
  }, [])
  useEffect(() => { void load() }, [load])

  const create = async () => {
    if (!name.trim()) return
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
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body font-title text-(--color-fg)">{list === null ? 'Memuat token…' : list.length ? `${list.length} token aktif` : 'Belum ada token'}</span>
          <span className="text-caption text-(--color-muted)">{used ? `Terakhir dipakai ${date(used.last_used!)} oleh ${used.name}` : 'Untuk agen seperti Claude yang membaca atau menyunting peta lewat MCP.'}</span>
        </span>
        <Button variant="secondary" size="sm" label={open ? 'Tutup' : 'Kelola'} aria-expanded={open} onClick={() => setOpen((v) => !v)} />
      </div>
      {open && <>
      {fresh && (
        <Banner
          status="success"
          title={`Token ${fresh.name} dibuat. Salin sekarang: token ini tidak akan ditampilkan lagi.`}
          description={
            <span className="mt-2 flex flex-wrap items-center gap-2">
              <code className="min-w-0 break-all rounded-chip border border-(--color-border) bg-(--color-surface) px-2 py-1 font-mono text-caption text-(--color-fg)">{fresh.token}</code>
              <Button variant="secondary" size="sm" label="Salin" icon={<Copy aria-hidden="true" />} onClick={() => void copy(fresh.token)} />
            </span>
          }
        />
      )}

      {list && list.length > 0 && (
        <ul className="flex flex-col divide-rule">
          {list.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-2 text-body text-(--color-fg)">
                  <span className="truncate">{t.name}</span>
                  <Badge variant="neutral" label={t.scope === 'write' ? 'Baca dan tulis' : 'Baca saja'} />
                </span>
                <span className="font-mono text-caption text-(--color-muted)">
                  {t.prefix}… · dibuat {date(t.created)} · {t.expires ? `berlaku sampai ${date(t.expires)}` : 'tanpa batas'} · {t.last_used ? `terakhir dipakai ${date(t.last_used)}` : 'belum dipakai'}
                </span>
              </span>
              <Button variant={confirm === t.id ? 'primary' : 'secondary'} size="sm" label={confirm === t.id ? 'Yakin cabut?' : 'Cabut'} onClick={() => void revoke(t)} />
            </li>
          ))}
        </ul>
      )}
      {list && list.length === 0 && !fresh && <p className="text-caption text-(--color-muted)">Belum ada token aktif.</p>}

      <span className="flex flex-wrap items-end gap-3">
        <TextInput label="Nama token" placeholder="mis. Claude di laptop" value={name} onChange={setName} onEnter={() => void create()} width={220} size="sm" />
        <Selector label="Masa berlaku" size="sm" variant="input" width={140} value={days} onChange={(v) => setDays(String(v))} options={DAYS} />
        <Button variant="primary" size="sm" label="Buat token" isDisabled={!name.trim() || busy} onClick={() => void create()} />
      </span>
      {viewer
        ? <p className="text-caption text-(--color-muted)">Peran viewer: token hanya bisa membaca peta.</p>
        : <CheckboxInput label="Baca saja (agen tidak bisa menyunting peta)" value={readOnly} onChange={setReadOnly} />}
      </>}
    </div>
  )
}
