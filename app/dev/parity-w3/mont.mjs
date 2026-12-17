// mont.mjs <dir> <id...>: tempel astryx / ui / diff berurutan ke satu PNG (x3 zoom) di <dir>/m.png
import sharp from 'sharp'
const [, , dir, ...ids] = process.argv
const parts = []
for (const id of ids) for (const k of ['astryx', 'ui', 'diff']) parts.push(await sharp(`${dir}/${id}.${k}.png`).resize({ kernel: 'nearest', width: undefined }).png().toBuffer({ resolveWithObject: true }))
const W = Math.max(...parts.map((p) => p.info.width)), H = parts.reduce((a, p) => a + p.info.height + 4, 0)
let y = 0
await sharp({ create: { width: W, height: H, channels: 3, background: '#ff00ff' } }).composite(parts.map((p) => { const o = { input: p.data, left: 0, top: y }; y += p.info.height + 4; return o })).png().toFile(`${dir}/m.png`)
