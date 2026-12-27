import './globals'
import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import type { ReactNode } from 'react'

// Tanpa metadata.title: halaman dinamis mengalirkan metadata setelah hidrasi dan menimpa document.title yang diset Shell per halaman.
// Judul awal diset skrip kepala di bawah.
export const metadata: Metadata = {
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon.svg?v=3', type: 'image/svg+xml' },
      { url: '/favicon.ico?v=3', sizes: '48x48' },
    ],
    apple: '/apple-touch-icon.png?v=3',
  },
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#FFFFFF', colorScheme: 'light dark' }

const darkInit = `document.title="Campus NetMap";try{var t=localStorage.getItem("netmap-theme");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`
// Pseudo-kelas WebMCP: lightningcss membuang aturan dengan pseudo-kelas yang tidak dikenalnya, jadi aturan ini tidak boleh lewat src/index.css.
// <style> mentah di layout dikirim apa adanya ke browser.
const webmcpCss = `form:tool-form-active{outline:2px solid var(--color-interactive);outline-offset:2px;border-radius:var(--radius-control);background-color:color-mix(in oklch,var(--color-interactive) 8%,transparent)}:tool-submit-active{outline:2px solid var(--color-interactive);outline-offset:2px;box-shadow:0 0 0 4px color-mix(in oklch,var(--color-interactive) 25%,transparent)}`

export default function RootLayout({ children }: { children: ReactNode }) {
  const metricsSource =
    process.env.METRICS_SOURCE === 'vendors' ||
    process.env.NETMAP_VENDOR_MODE === 'live' ||
    process.env.NETMAP_VENDOR_MODE === 'mock'
      ? 'vendors'
      : 'dummy'
  return (
    <html lang="id" data-metrics-source={metricsSource} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: webmcpCss }} />
      </head>
      <body>
        <Script id="dark-init" strategy="beforeInteractive">{darkInit}</Script>
        <div id="root">{children}</div>
      </body>
    </html>
  )
}
