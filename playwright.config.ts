import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { defineConfig } from '@playwright/test'

// Tes E2E Playwright (lihat docs/testing.md). Dua viewport, masing-masing punya server dan database seed sendiri
// (e2e/serve.ts, NETMAP_DATA di folder tmp), supaya tes desktop dan ponsel tidak saling mengubah data.
//   npm run test:e2e   (menjalankan "next build" sekali; E2E_SKIP_BUILD=1 bila .next/ sudah dibangun, mis. di CI)
// Kredensial admin tes dibuat acak per run kecuali E2E_USER/E2E_PASS diisi. Nilai ini diwarisi worker lewat env.
process.env.E2E_USER ||= 'e2e-admin'
process.env.E2E_PASS ||= randomBytes(12).toString('hex')

// Build sekali per run: config dimuat ulang tiap worker, jadi E2E_BUILT (diwarisi worker lewat env) mencegah build ganda.
if (!process.env.E2E_BUILT && process.env.E2E_SKIP_BUILD !== '1') {
  execFileSync(process.execPath, ['node_modules/next/dist/bin/next', 'build'], { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } })
}
process.env.E2E_BUILT = '1'

const CI = !!process.env.CI
// Port 5173-5177 dan 3073-3075 dipakai server sungguhan; e2e/serve.ts juga menolaknya.
const PORTS = { desktop: Number(process.env.E2E_PORT_DESKTOP) || 5191, mobile: Number(process.env.E2E_PORT_MOBILE) || 5192 }
const base = (p: number) => `http://127.0.0.1:${p}`
const activeProjects =
  process.env.E2E_PROJECT === 'desktop'
    ? (['desktop'] as const)
    : process.env.E2E_PROJECT === 'mobile'
      ? (['mobile'] as const)
      : (['desktop', 'mobile'] as const)

export default defineConfig({
  testDir: './e2e',
  // mobileAudit.spec.ts adalah skrip audit manual (AUDIT_PHASE=baseline|after); tanpa AUDIT_PHASE ia hanya mengambil 120 tangkapan layar tanpa assertion.
  testIgnore: process.env.AUDIT_PHASE ? [] : ['**/mobileAudit.spec.ts'],
  outputDir: './test-results',
  // Satu file per worker; file editor sendiri berjalan serial (state peta bersama di satu server)
  fullyParallel: false,
  workers: CI ? 2 : undefined,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: CI ? [['github'], ['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]] : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    reducedMotion: 'reduce',
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    launchOptions: {
      // MapLibre butuh WebGL; di runner tanpa GPU Chromium memakai SwiftShader
      args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
    },
  },
  projects: [
    {
      name: 'desktop',
      use: { browserName: 'chromium', viewport: { width: 1440, height: 900 }, baseURL: base(PORTS.desktop) },
    },
    {
      name: 'mobile',
      use: { browserName: 'chromium', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, baseURL: base(PORTS.mobile) }, // ponsel sungguhan: tanpa isMobile/hasTouch target sentuh 44px tak aktif dan tes lolos palsu
    },
  ],
  webServer: activeProjects.map((name) => ({
    command: 'node e2e/serve.ts',
    url: `${base(PORTS[name])}/healthz`,
    env: { E2E_PORT: String(PORTS[name]), E2E_USER: process.env.E2E_USER!, E2E_PASS: process.env.E2E_PASS! },
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: 'pipe' as const,
    stderr: 'pipe' as const,
  })),
})
