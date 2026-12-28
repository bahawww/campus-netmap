import { stubGlobal } from './helpers/jestCompat'
import * as Y from 'yjs'
import { KINDS, idOf } from '../server/kinds'
import { rectRing } from '../src/geo'

// Uji undo dua klien dan batas tumpukan undo (A5 -> perbaikan K7). Klien A = ydoc aplikasi (lewat aksi useDataStore, origin LOCAL).
// Klien B = Y.Doc kedua yang disinkronkan manual.

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati, lalu matikan provider
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../src/dataStore')
const { beginEdit, maps, provider, redo, undoAll, undoManager, undo, useUndo, ydoc } = require('../src/collab')
const FROM_A = 'uji-dari-a' // origin update klien B yang diterapkan ke A; dilewati saat dikirim balik
const FROM_B = 'uji-dari-b'
const OUT = rectRing([110.43, -7.05], [110.432, -7.048])
const SW = 'dev-sw'
const AP = 'dev-ap'
const SW_POS: [number, number] = [110.4305, -7.0495]
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

type Dev = { properties: { id: string; name: string }; geometry: { coordinates: number[] } }
const nameOf = (doc: Y.Doc, id: string) => (doc.getMap('devices').get(id) as Dev).properties.name
const posOf = (doc: Y.Doc, id: string) => (doc.getMap('devices').get(id) as Dev).geometry.coordinates
const hasDev = (doc: Y.Doc, id: string) => doc.getMap('devices').has(id)
const dev = (id: string, name: string, lng: number, lat: number) => ({
  type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] },
  properties: { id, building: 'b1', level: 0, name, type: 'switch', ip: id === SW ? '10.0.0.1' : '10.0.0.2', status: 'up', room: '' },
})

// Keadaan awal tetap. Origin SEED tidak masuk undo, seperti seed di dataStore.load
const seed = () => ydoc.transact(() => {
  for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
  maps.buildings.set('b1', { id: 'b1', name: 'Gedung A', center: [110.431, -7.049], outline: OUT, zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }] })
  maps.devices.set(SW, dev(SW, 'SW-1', ...SW_POS))
  maps.devices.set(AP, dev(AP, 'AP-1', 110.4315, -7.0485))
}, 'seed')

// Klien B menulis objek utuh per kunci, seperti collab.ts (whole-object per key)
let B: Y.Doc
let connected = true
let unlink = () => {}
const bSet = (kind: string, id: string, fn: (v: Dev) => Dev) => B.transact(() => {
  const m = B.getMap(kind)
  m.set(id, fn(m.get(id) as Dev))
}, 'B')
const bRename = (id: string, name: string) => bSet('devices', id, (v) => ({ ...v, properties: { ...v.properties, name } }))

// Dua arah. Update A yang diterapkan ke B memakai origin FROM_A, dan sebaliknya; origin itu tidak dikirim balik.
function link() {
  const toB = (u: Uint8Array, origin: unknown) => { if (connected && origin !== FROM_B) Y.applyUpdate(B, u, FROM_A) }
  const toA = (u: Uint8Array, origin: unknown) => { if (connected && origin !== FROM_A) Y.applyUpdate(ydoc, u, FROM_B) }
  ydoc.on('update', toB)
  B.on('update', toA)
  return () => { ydoc.off('update', toB); B.off('update', toA) }
}
// Sambung ulang: tukar selisih keadaan, seperti sinkron awal provider
function reconnect() {
  connected = true
  Y.applyUpdate(B, Y.encodeStateAsUpdate(ydoc, Y.encodeStateVector(B)), FROM_A)
  Y.applyUpdate(ydoc, Y.encodeStateAsUpdate(B, Y.encodeStateVector(ydoc)), FROM_B)
}

// Pemulihan versi di server: salinan replaceAll (server/doc.ts) dengan origin RESTORE. Server diwakili doc B.
function restoreOnServer(srv: Y.Doc, snap: Record<string, unknown[]>) {
  srv.transact(() => {
    for (const k of KINDS) {
      const m = srv.getMap(k)
      const keep = new Map((snap[k] ?? []).map((v) => [idOf(k, v), v]))
      for (const key of [...m.keys()]) if (!keep.has(key)) m.delete(key)
      keep.forEach((v, key) => { if (JSON.stringify(m.get(key)) !== JSON.stringify(v)) m.set(key, v) })
    }
  }, 'restore')
}
const snapshot = () => Object.fromEntries(KINDS.map((k) => [k, [...maps[k].values()].map((v) => JSON.parse(JSON.stringify(v)))])) as Record<string, unknown[]>

const act = () => useDataStore.getState()

beforeAll(async () => {
  provider.synced = true
  provider.disconnect()
  seed()
  await useDataStore.getState().load()
})

beforeEach(() => {
  seed()
  undoManager.clear()
  B = new Y.Doc()
  Y.applyUpdate(B, Y.encodeStateAsUpdate(ydoc), FROM_A)
  connected = true
  unlink = link()
})
afterEach(() => { unlink(); B.destroy() })

describe('undo dua klien (karakterisasi, A5)', () => {
  // 1. Entitas berbeda: edit B tidak ikut mundur saat A undo.
  it('1. A dan B mengedit entitas berbeda; undo A hanya membalik edit A', () => {
    act().updateDevice(SW, { name: 'SW-1A' })
    undoManager.stopCapturing()
    bRename(AP, 'AP-1B')

    expect(nameOf(ydoc, SW)).toBe('SW-1A')
    undo()
    expect(nameOf(ydoc, SW)).toBe('SW-1')
    expect(nameOf(ydoc, AP)).toBe('AP-1B')
    expect(nameOf(B, AP)).toBe('AP-1B')
    expect(nameOf(B, SW)).toBe('SW-1')
  })

  // 2. A memindah X, B mengganti nama X saat terputus. Keduanya menulis kunci yang sama.
  // Pemenang konflik ditentukan clientID (Yjs). Dua tes di bawah mengunci dua urutan itu.
  it('2a. PERILAKU SAAT INI: B menang konflik objek utuh, pindah A hilang sebelum undo', () => {
    B.clientID = ydoc.clientID + 1
    connected = false
    act().moveDevices([[SW, [110.4308, -7.0492]]])
    bRename(SW, 'SW-1B')
    expect(posOf(ydoc, SW)).toEqual([110.4308, -7.0492])
    reconnect()

    // Pindah A tidak sampai ke hasil akhir: objek B (posisi lama) menang sebagai satu nilai utuh
    expect(nameOf(ydoc, SW)).toBe('SW-1B')
    expect(posOf(ydoc, SW)).toEqual(SW_POS)
    expect(posOf(B, SW)).toEqual(SW_POS)

    undoManager.stopCapturing()
    undo() // undo A tidak mengubah hasil akhir
    expect(nameOf(ydoc, SW)).toBe('SW-1B')
    expect(posOf(ydoc, SW)).toEqual(SW_POS)
    expect(nameOf(B, SW)).toBe('SW-1B')
  })

  it('2b. undo A tidak menghapus perangkat X dari kedua klien saat A menang konflik', () => {
    B.clientID = ydoc.clientID - 1
    connected = false
    act().moveDevices([[SW, [110.4308, -7.0492]]])
    bRename(SW, 'SW-1B')
    reconnect()

    // A menang: pindah A ada, rename B hilang diam-diam
    expect(posOf(ydoc, SW)).toEqual([110.4308, -7.0492])
    expect(nameOf(B, SW)).toBe('SW-1')

    undoManager.stopCapturing()
    undo()
    expect(hasDev(ydoc, SW)).toBe(true)
    expect(hasDev(B, SW)).toBe(true)
    expect(posOf(ydoc, SW)).toEqual([110.4308, -7.0492])
    expect(posOf(B, SW)).toEqual([110.4308, -7.0492])
    expect(nameOf(ydoc, SW)).toBe('SW-1')
    expect(nameOf(B, SW)).toBe('SW-1')
    expect(hasDev(ydoc, AP)).toBe(true)
  })

  // 3. A dan B mengedit X bersamaan (tanpa sinkron), lalu sinkron, lalu A undo.
  it('3a. B menang konflik bersamaan; undo A tidak menimpa hasil B', () => {
    B.clientID = ydoc.clientID + 1
    connected = false
    act().updateDevice(SW, { name: 'SW-A' })
    bRename(SW, 'SW-B')
    reconnect()
    expect(nameOf(ydoc, SW)).toBe('SW-B')
    expect(nameOf(B, SW)).toBe('SW-B')

    undoManager.stopCapturing()
    undo()
    expect(nameOf(ydoc, SW)).toBe('SW-B')
    expect(nameOf(B, SW)).toBe('SW-B')
  })

  it('3b. undo A tidak menghapus perangkat X dari kedua klien saat A menang konflik bersamaan', () => {
    B.clientID = ydoc.clientID - 1
    connected = false
    act().updateDevice(SW, { name: 'SW-A' })
    bRename(SW, 'SW-B')
    reconnect()
    expect(nameOf(ydoc, SW)).toBe('SW-A')

    undoManager.stopCapturing()
    undo()
    expect(hasDev(ydoc, SW)).toBe(true)
    expect(hasDev(B, SW)).toBe(true)
    expect(nameOf(ydoc, SW)).toBe('SW-A')
    expect(nameOf(B, SW)).toBe('SW-A')
  })

  it('3c. A mengedit X dua kali saat B mengedit bersamaan (A menang): undo ke-1 mundur ke edit A1, undo ke-2 tidak menghapus X', () => {
    B.clientID = ydoc.clientID - 1
    connected = false
    act().updateDevice(SW, { name: 'SW-A1' })
    undoManager.stopCapturing()
    act().updateDevice(SW, { name: 'SW-A2' })
    bRename(SW, 'SW-B')
    reconnect()
    expect(nameOf(ydoc, SW)).toBe('SW-A2')

    undoManager.stopCapturing()
    undo()
    expect(nameOf(ydoc, SW)).toBe('SW-A1')
    expect(nameOf(B, SW)).toBe('SW-A1')

    undo()
    expect(hasDev(ydoc, SW)).toBe(true)
    expect(hasDev(B, SW)).toBe(true)
    expect(nameOf(ydoc, SW)).toBe('SW-A1')
    expect(nameOf(B, SW)).toBe('SW-A1')
  })

  it('3d. transaksi campuran: SW berkonflik (A menang) dan AP tanpa konflik; undo A membalik AP tanpa menghapus SW', () => {
    B.clientID = ydoc.clientID - 1
    connected = false
    act().updateDevice(SW, { name: 'SW-A' })
    act().updateDevice(AP, { name: 'AP-A' })
    bRename(SW, 'SW-B')
    reconnect()
    expect(undoManager.undoStack.length).toBe(1)

    undoManager.stopCapturing()
    undo()
    expect(hasDev(ydoc, SW)).toBe(true)
    expect(hasDev(B, SW)).toBe(true)
    expect(nameOf(ydoc, AP)).toBe('AP-1')
    expect(nameOf(B, AP)).toBe('AP-1')
  })

  // 4. Pemulihan versi lalu undo A.
  it('4a. setelah pemulihan versi, undo A tidak memunculkan entitas dari sebelum pemulihan', () => {
    const s0 = snapshot() // versi yang dipulihkan: tanpa AP-NEW, SW masih "SW-1"
    act().addDevices('b1', 0, [{ type: 'ap', pt: [110.4312, -7.0488], name: 'AP-NEW', ip: '10.0.0.9' }])
    const newId = [...maps.devices.keys()].find((k) => !s0.devices.some((d) => (d as Dev).properties.id === k))!
    undoManager.stopCapturing()
    act().updateDevice(SW, { name: 'SW-1X' })
    undoManager.stopCapturing()
    restoreOnServer(B, s0)
    expect(maps.devices.has(newId)).toBe(false)
    expect(nameOf(ydoc, SW)).toBe('SW-1')

    undo() // membalik edit nama A (sudah tertimpa pemulihan)
    undo() // membalik penambahan AP-NEW oleh A
    expect(maps.devices.has(newId)).toBe(false)
    expect(nameOf(B, SW)).toBe(nameOf(ydoc, SW))
  })

  it('4b. undo A setelah pemulihan tidak menimpa edit B yang dibuat sesudah pemulihan', () => {
    const s0 = snapshot()
    act().updateDevice(SW, { name: 'SW-1X' })
    undoManager.stopCapturing()
    restoreOnServer(B, s0)
    bRename(SW, 'SW-B-PASCA')
    expect(nameOf(ydoc, SW)).toBe('SW-B-PASCA')

    undo()
    expect(nameOf(ydoc, SW)).toBe('SW-B-PASCA')
    expect(nameOf(B, SW)).toBe('SW-B-PASCA')
  })

  // 5. captureTimeout 500 ms: dua edit berurutan digabung jadi satu langkah undo.
  it('5a. dua edit dalam 500 ms digabung jadi satu langkah undo', () => {
    act().updateDevice(SW, { name: 'S1' })
    act().updateDevice(SW, { name: 'S2' })
    expect(undoManager.undoStack.length).toBe(1)
    undo()
    expect(nameOf(ydoc, SW)).toBe('SW-1')
    expect(undoManager.undoStack.length).toBe(0)
  })

  it('5b. dua edit dengan jeda > 500 ms dicatat terpisah', async () => {
    act().updateDevice(SW, { name: 'T1' })
    await sleep(600)
    act().updateDevice(SW, { name: 'T2' })
    expect(undoManager.undoStack.length).toBe(2)
    undo()
    expect(nameOf(ydoc, SW)).toBe('T1')
    undo()
    expect(nameOf(ydoc, SW)).toBe('SW-1')
  })

  // 6. Penambahan baru + undo/redo dan edit berurutan pada entitas milik B tetap bekerja (regresi invarian 14).
  it('6. tambah perangkat baru tetap dihapus oleh undo dan kembali oleh redo; edit berurutan milik B tetap mundur', () => {
    const added = act().addDevices('b1', 0, [{ type: 'ap', pt: [110.4312, -7.0488], name: 'AP-BARU', ip: '10.0.0.19' }])
    const newId = added[0]
    expect(hasDev(ydoc, newId)).toBe(true)
    undoManager.stopCapturing()
    undo()
    expect(hasDev(ydoc, newId)).toBe(false)
    expect(hasDev(B, newId)).toBe(false)
    redo()
    expect(hasDev(ydoc, newId)).toBe(true)

    undoManager.stopCapturing()
    B.transact(() => B.getMap('devices').set('dev-b', dev('dev-b', 'B-ASAL', 110.4311, -7.0489)), 'B')
    act().updateDevice('dev-b', { name: 'B-OLEH-A' })
    undoManager.stopCapturing()
    undo()
    expect(nameOf(ydoc, 'dev-b')).toBe('B-ASAL')
    expect(nameOf(B, 'dev-b')).toBe('B-ASAL')
  })

  // 7. Batas tumpukan undo 200 langkah (K7).
  it('8. undoAll hanya membatalkan perubahan sejak beginEdit; sesi yang sudah selesai tetap', () => {
    const st = useDataStore.getState()
    st.updateDevice(SW, { name: 'sesi-1' })
    beginEdit()
    expect(useUndo.getState()).toMatchObject({ canUndo: true, dirty: false })
    st.updateDevice(SW, { name: 'sesi-2' })
    undoManager.stopCapturing()
    st.updateDevice(AP, { name: 'sesi-2b' })
    expect(useUndo.getState().dirty).toBe(true)
    undoAll()
    expect(nameOf(ydoc, SW)).toBe('sesi-1')
    expect(nameOf(ydoc, AP)).toBe('AP-1')
    expect(useUndo.getState().dirty).toBe(false)
  })

  it('7. tumpukan undo dibatasi 200 langkah; langkah terlama dibuang', () => {
    for (let i = 1; i <= 205; i++) {
      act().updateDevice(SW, { name: `S-${i}` })
      undoManager.stopCapturing()
    }
    expect(undoManager.undoStack.length).toBe(200)
    expect(useUndo.getState().canUndo).toBe(true)

    for (let i = 0; i < 200; i++) undo()
    expect(undoManager.undoStack.length).toBe(0)
    expect(useUndo.getState().canUndo).toBe(false)
    expect(nameOf(ydoc, SW)).toBe('S-5')
  })
})
