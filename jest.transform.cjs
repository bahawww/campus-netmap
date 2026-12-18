// Pembungkus transformer SWC next/jest. Jest memuat modul sebagai CommonJS, jadi sebelum SWC
// import.meta.url/dirname/filename diganti padanan CJS (kode app dan tes memakai ketiganya, tidak ada bentuk import.meta lain).
// process.getBuiltinModule, bukan require: sebagian berkas punya `const require = createRequire(import.meta.url)` sendiri.
const { createTransformer } = require('next/dist/build/swc/jest-transformer')

const META = /\bimport\.meta\.(url|dirname|filename)\b/g
const CJS = {
  url: "process.getBuiltinModule('node:url').pathToFileURL(__filename).href",
  dirname: '__dirname',
  filename: '__filename',
}

const preTransform = (src, filename) =>
  filename.includes('/node_modules/') || !src.includes('import.meta') ? src : src.replace(META, (_, k) => CJS[k])

module.exports = {
  createTransformer(options) {
    const swc = createTransformer(options)
    const wrap = (fn) => (src, filename, opts) => fn.call(swc, preTransform(src, filename), filename, opts)
    return {
      ...swc,
      process: wrap(swc.process),
      ...(swc.processAsync ? { processAsync: wrap(swc.processAsync) } : {}),
      getCacheKey: swc.getCacheKey ? (src, filename, opts) => swc.getCacheKey(src, filename, opts) + '|netmap-meta-v3' : undefined,
    }
  },
}
