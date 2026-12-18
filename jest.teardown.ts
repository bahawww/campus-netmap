// Provider Yjs (src/collab) di happy-dom terus menyambung ulang ke port mati; tiap close menjadwalkan timer baru, sehingga
// teardown happy-dom (abort() menunggu semua timer) tidak pernah selesai. Worker Vitest dimatikan begitu saja, Jest menunggu.
// Catat setiap provider yang tersambung dan putuskan setelah semua tes di berkas selesai.
if (typeof window !== 'undefined') {
  const { WebsocketProvider } = require('y-websocket') as typeof import('y-websocket')
  const live = new Set<InstanceType<typeof WebsocketProvider>>()
  const connect = WebsocketProvider.prototype.connect
  WebsocketProvider.prototype.connect = function (this: InstanceType<typeof WebsocketProvider>) {
    live.add(this)
    return connect.call(this)
  }
  afterAll(() => {
    for (const p of live) p.disconnect()
    live.clear()
  })
}
