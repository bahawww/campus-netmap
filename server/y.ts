import { createRequire } from 'node:module'
import { dirname } from 'node:path'

// Satu-satunya pintu server ke yjs / y-websocket. Server bergantung pada perilaku internal util server y-websocket 2.x
// (bin/utils). Asumsi itu diperiksa di sini saat start; kalau tidak terpenuhi server menolak jalan, bukan diam-diam salah.
// y-websocket 3.x tidak lagi punya bin/utils (server pindah ke @y/websocket-server): package.json mengunci ^2.
const require = createRequire(import.meta.url)

// Persistensi bawaan util (YPERSISTENCE → y-leveldb) menghancurkan dokumen saat klien terakhir putus, padahal monitor,
// versions, dan validator memegang dokumen itu. Persistensi kita sendiri di doc.ts (SQLite).
if (process.env.YPERSISTENCE !== undefined) throw new Error('netmap: YPERSISTENCE tidak didukung (persistensi memakai SQLite di server/doc.ts). Hapus variabel itu.')
// GC=false/0 membuat dokumen terus membesar (riwayat hapus tidak pernah dibuang)
if (process.env.GC === 'false' || process.env.GC === '0') throw new Error('netmap: GC=false tidak didukung. Hapus variabel GC.')

// Yjs harus satu instance dengan yang dipakai util (versi CommonJS); dua salinan = update/instanceof kacau
const utilsPath = require.resolve('y-websocket/bin/utils')
if (require.resolve('yjs', { paths: [dirname(utilsPath)] }) !== require.resolve('yjs')) throw new Error('netmap: y-websocket memakai salinan yjs lain. Jalankan npm dedupe.')

export const Y = require('yjs') as typeof import('yjs')
const utils = require(utilsPath) as typeof import('y-websocket/bin/utils')
if (utils.getPersistence() !== null) throw new Error('netmap: persistensi util y-websocket aktif, seharusnya mati')
export const { getYDoc, setupWSConnection } = utils

// Protokol pesan y-websocket: varUint jenis (0 = sync, didefinisikan di bin/utils dan tidak diekspor), lalu subjenis sync dari y-protocols
const sync = require('y-protocols/sync') as { messageYjsSyncStep2: number; messageYjsUpdate: number }
export const MSG_SYNC = 0
export const SYNC_WRITES = new Set([sync.messageYjsSyncStep2, sync.messageYjsUpdate]) // subjenis yang membawa perubahan dokumen
if ([MSG_SYNC, ...SYNC_WRITES].some((n) => n > 127)) throw new Error('netmap: konstanta protokol y-websocket berubah') // filter membaca satu byte per varUint
