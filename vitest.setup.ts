// happy-dom menolak `finished` animasi WAAPI (transisi halaman, kontrol bergerak) saat dibatalkan: AbortError tak tertangani. Tes tidak butuh animasi sungguhan.
if (typeof Element !== 'undefined') {
  Element.prototype.animate = (() => {
    const done = Promise.resolve()
    return {
      finished: done,
      ready: done,
      playState: 'finished',
      currentTime: 0,
      onfinish: null,
      oncancel: null,
      cancel() {},
      finish() {},
      play() {},
      pause() {},
      reverse() {},
      addEventListener() {},
      removeEventListener() {},
    }
  }) as unknown as Element['animate']
}
