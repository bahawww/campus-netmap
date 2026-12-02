// ID entitas Y.Map: kunci sama = entitas lain tertimpa diam-diam. Waktu + penghitung sesi (unik di satu klien, juga di milidetik yang sama)
// + 8 karakter acak kripto (antar-klien ~41 bit). crypto.getRandomValues, bukan randomUUID: randomUUID tidak ada di HTTP non-localhost (LAN).
let seq = 0
const rand = () => { const a = new Uint32Array(2); crypto.getRandomValues(a); return (a[0].toString(36) + a[1].toString(36)).padEnd(8, '0').slice(0, 8) }
export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${(seq++ % 46656).toString(36).padStart(3, '0')}${rand()}`
