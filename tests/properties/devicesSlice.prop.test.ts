import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Gate S2: Tailwind rounded-full = 2147483647px; borderRadius 9999 menggeser radius terhitung (3.35544e+07px -> 9999px)
const FILES = ['components/DevicePanel.tsx', 'pages/Devices.tsx', 'components/PortGrid.tsx', 'components/RackElevation.tsx', 'components/RackSection.tsx']

describe('perangkat/rak: pil penuh', () => {
  it.each(FILES)('%s tidak memakai borderRadius 9999', (f) => {
    expect(readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8')).not.toMatch(/borderRadius:\s*9999\b/)
  })
})
