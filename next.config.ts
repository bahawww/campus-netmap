import type { NextConfig } from 'next'

const config: NextConfig = {
  typescript: { tsconfigPath: 'tsconfig.next.json' },
  allowedDevOrigins: ['map.louvre.my.id'],
}
export default config
