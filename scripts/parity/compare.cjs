// Hitung piksel beda antar tangkapan. Angka utama = minimum atas semua pasangan base-vs-new; derau = maksimum base-vs-base / new-vs-new.
const sharp = require('sharp'), fs = require('fs')
const N = Number(process.env.REPEATS || 2), dir = '/o/shots/'
const read = (f) => sharp(dir + f).raw().toBuffer({ resolveWithObject: true })
const ids = (p) => Array.from({ length: N }, (_, i) => p + (i + 1))
function count(x, y) {
  if (x.info.width !== y.info.width || x.info.height !== y.info.height) return { n: Infinity }
  const ch = x.info.channels; let n = 0, md = 0
  for (let i = 0; i < x.data.length; i += ch) { let d = 0; for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(x.data[i + k] - y.data[i + k])); if (d) { n++; if (d > md) md = d } }
  return { n, md }
}
;(async () => {
  const keys = fs.readdirSync(dir).filter((f) => f.startsWith('b1_')).map((f) => f.slice(3, -4))
  const rows = ['| rute | viewport | tema | piksel beda (min base-vs-new) | maks delta kanal | derau base-base | derau new-new |', '|---|---|---|---|---|---|---|']
  let bad = 0
  for (const k of keys) {
    const img = {}; for (const t of [...ids('b'), ...ids('n')]) img[t] = await read(`${t}_${k}.png`)
    let best = { n: Infinity }, bp = null
    for (const a of ids('b')) for (const b of ids('n')) { const c = count(img[a], img[b]); if (c.n < best.n) { best = c; bp = [a, b] } }
    const noise = async (tags) => { let m = 0; for (let i = 0; i < tags.length; i++) for (let j = i + 1; j < tags.length; j++) m = Math.max(m, count(img[tags[i]], img[tags[j]]).n); return tags.length > 1 ? m : '-' }
    const [route, vp, theme] = [k.slice(0, k.lastIndexOf('_', k.lastIndexOf('_') - 1)), ...k.split('_').slice(-2)]
    rows.push(`| ${route} | ${vp === 'd' ? '1440x900' : '390x844'} | ${theme} | ${best.n} | ${best.md ?? '-'} | ${await noise(ids('b'))} | ${await noise(ids('n'))} |`)
    if (best.n) { // PNG selisih untuk pasangan terbaik: piksel beda merah, sisanya pudar
      bad++; const a = img[bp[0]], b = img[bp[1]], ch = a.info.channels, out = Buffer.alloc(a.info.width * a.info.height * 3)
      for (let i = 0, o = 0; i < a.data.length; i += ch, o += 3) {
        const d = a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]
        if (d) { out[o] = 255; out[o + 1] = 0; out[o + 2] = 0 } else { const g = 255 - (255 - a.data[i]) * 0.25; out[o] = out[o + 1] = out[o + 2] = g }
      }
      await sharp(out, { raw: { width: a.info.width, height: a.info.height, channels: 3 } }).png().toFile(`/o/diff/${k}.png`)
    }
  }
  rows.push('', `${keys.length} kombinasi, ${bad} dengan selisih > 0.`)
  fs.writeFileSync('/o/table.md', rows.join('\n') + '\n')
})()
