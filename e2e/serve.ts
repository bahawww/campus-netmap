// Server sekali pakai untuk tes E2E (dipanggil oleh playwright.config.ts lewat webServer).
// Membuat folder data sementara (NETMAP_DATA), menjalankan server produksi (NODE_ENV=production node server/index.ts) yang menyajikan
// app lewat Next dari .next/ yang sudah dibangun (playwright.config.ts menjalankan "next build" sekali), lalu menghapus folder itu saat dihentikan. Database kosong otomatis diisi dari public/data (seed).
//
// Env: E2E_PORT (wajib), E2E_USER + E2E_PASS (admin pertama), E2E_KEEP_DATA=1 (folder data tidak dihapus, untuk diperiksa).
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const port = process.env.E2E_PORT
const user = process.env.E2E_USER
const pass = process.env.E2E_PASS
if (!port || !user || !pass) {
  console.error('e2e/serve.ts: E2E_PORT, E2E_USER, E2E_PASS wajib diisi (biasanya oleh playwright.config.ts)')
  process.exit(1)
}
// Port 5173-5177 dan 3073-3075 dipakai prod/beta/alpha/f0/e2e lama: jangan pernah disentuh
if (/^(517[3-7]|307[3-5])$/.test(port)) {
  console.error(`e2e/serve.ts: menolak port ${port} (5173-5177 dan 3073-3075 dipakai server sungguhan)`)
  process.exit(1)
}
if (!existsSync(join(root, '.next', 'BUILD_ID'))) {
  console.error('e2e/serve.ts: .next/ belum ada. Jalankan "npx next build" dulu.')
  process.exit(1)
}

const dataDir = mkdtempSync(join(tmpdir(), 'netmap-e2e-'))
console.log(`e2e/serve.ts: port ${port}, data ${dataDir}`)

const child = spawn(process.execPath, ['server/index.ts'], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    NODE_ENV: 'production',
    HOST: '127.0.0.1',
    PORT: port,
    NETMAP_DATA: dataDir,
    NETMAP_USER: user,
    NETMAP_PASS: pass,
    NODE_OPTIONS: '--disable-warning=ExperimentalWarning',
  },
})

let stopping = false
const cleanup = () => {
  if (process.env.E2E_KEEP_DATA === '1') console.log(`e2e/serve.ts: data disimpan di ${dataDir}`)
  else rmSync(dataDir, { recursive: true, force: true })
}
const stop = () => {
  if (stopping) return
  stopping = true
  child.kill('SIGTERM')
}
process.on('SIGTERM', stop)
process.on('SIGINT', stop)
child.on('exit', (code, signal) => {
  cleanup()
  process.exit(stopping ? 0 : (code ?? (signal ? 1 : 0)))
})
