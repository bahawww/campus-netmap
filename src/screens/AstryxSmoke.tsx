// Halaman cek fondasi Astryx (PLAN F5). Hanya dev: App.tsx memuatnya lewat import.meta.env.DEV,
// jadi tidak ada di vite build. Tidak dibuat untuk pengguna.
import { useEffect, useState } from 'react'
import * as stylex from '@stylexjs/stylex'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Dialog } from '@astryxdesign/core/Dialog'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Table } from '@astryxdesign/core/Table'
import { TextInput } from '@astryxdesign/core/TextInput'
import { Toast } from '@astryxdesign/core/Toast'
import { VStack } from '@astryxdesign/core/VStack'
import { Router } from '@lucasmarkes/hairline/react'
import { useTheme, type ThemeMode } from '../theme'
import { t } from '../styles/ui'

const MODES: ThemeMode[] = ['system', 'light', 'dark']

export default function AstryxSmoke() {
  const [email, setEmail] = useState('')
  const [open, setOpen] = useState(false)
  const mode = useTheme((s) => s.mode)
  const setMode = useTheme((s) => s.setMode)

  // Cek fondasi: primitif harus punya padding. Kalau nol, reset atau layer di atasnya menimpa Astryx.
  useEffect(() => {
    const btn = document.querySelector<HTMLButtonElement>('[data-foundation-check] button')
    if (btn && getComputedStyle(btn).paddingInline === '0px') {
      console.error('Foundation broken: reset atau layer lain menimpa padding Astryx (lihat src/layers.css).')
    }
  }, [])

  return (
    <div data-foundation-check {...stylex.props(s.page)}>
      <VStack gap={4}>
        <h1 {...stylex.props(t.page)}>Cek fondasi Astryx</h1>
        <div {...stylex.props(s.modes)}>
          {MODES.map((m) => (
            <Button key={m} label={m === mode ? `${m} (aktif)` : m} variant={m === mode ? 'primary' : 'secondary'} onClick={() => setMode(m)} />
          ))}
        </div>
        <Button label="Primary action" variant="primary" />
        <TextInput label="Email" placeholder="you@example.com" value={email} onChange={setEmail} />
        <Card>Satu kartu dengan padding default</Card>
        <div {...stylex.props(s.dots)}>
          <StatusDot variant="success" label="Sehat" />
          <StatusDot variant="warning" label="Peringatan" />
          <StatusDot variant="error" label="Mati" />
        </div>
        <Table
          data={[
            { name: 'Router core-1', status: 'Sehat' },
            { name: 'Switch lt-2', status: 'Peringatan' },
          ]}
          columns={[
            { key: 'name', header: 'Perangkat' },
            { key: 'status', header: 'Status' },
          ]}
        />
        <Toast body="Perubahan tersimpan" type="info" isAutoHide autoHideDuration={5000} onDismiss={() => {}} />
        <Toast body="Gagal menyimpan: server menolak" type="error" isAutoHide={false} autoHideDuration={0} onDismiss={() => {}} />
        <div style={{ width: 160 }}><Router /></div>
        <Button label="Buka dialog" variant="secondary" onClick={() => setOpen(true)} />
        <Dialog isOpen={open} onOpenChange={setOpen}>
          <VStack gap={3}>
            <p>Isi dialog uji.</p>
            <Button label="Tutup" variant="primary" onClick={() => setOpen(false)} />
          </VStack>
        </Dialog>
      </VStack>
    </div>
  )
}

const s = stylex.create({
  page: { marginInline: 'auto', maxWidth: 960, padding: '1.5rem' },
  modes: { display: 'flex', gap: '0.5rem' },
  dots: { display: 'flex', alignItems: 'center', gap: '1rem' },
})
