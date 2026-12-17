import type { NextConfig } from 'next'

// Spike Fase 0: Next hanya menyajikan /spike dan /_next/*; server kustom (server/index.ts) memegang sisanya.
const config: NextConfig = {
  typescript: { tsconfigPath: 'tsconfig.next.json' },
}
export default config
