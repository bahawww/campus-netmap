import { stubGlobal } from './helpers/jestCompat'

// Slow 3G first visit: a large /collab step-2 can take >30s with no completed inbound frame.
// y-websocket then reconnects and Digital Twin load() gives up at 20s.
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { maps, provider, keepFirstSyncAlive, waitForCollabSync, COLLAB_SYNC_IDLE_MS, COLLAB_SYNC_CONNECTED_MS } = require('../src/collab') as typeof import('../src/collab')

describe('Digital Twin first collab sync on a slow link', () => {
  afterEach(() => {
    provider.synced = false
    provider.wsconnected = false
    provider.wsconnecting = false
    maps.buildings.clear()
    jest.useRealTimers()
  })

  it('keeps the y-websocket idle clock fresh until the first sync finishes', () => {
    jest.useFakeTimers()
    provider.synced = false
    provider.wsconnected = true
    provider.wsLastMessageReceived = 1_000
    const stop = keepFirstSyncAlive()
    jest.advanceTimersByTime(35_000)
    expect(provider.wsLastMessageReceived).toBeGreaterThan(1_000)
    expect(Date.now() - provider.wsLastMessageReceived).toBeLessThan(10_000)
    provider.synced = true
    const frozen = provider.wsLastMessageReceived
    jest.advanceTimersByTime(35_000)
    expect(provider.wsLastMessageReceived).toBe(frozen)
    stop()
  })

  it('does not give up at 20s while the collab socket is still connected', async () => {
    jest.useFakeTimers()
    provider.synced = false
    provider.wsconnected = true
    const pending = waitForCollabSync()
    const timed = pending.then(() => 'ok', (e: Error) => e.message)
    await jest.advanceTimersByTimeAsync(COLLAB_SYNC_IDLE_MS + 1_000)
    provider.synced = true
    provider.emit('sync', [true])
    await jest.advanceTimersByTimeAsync(500)
    await expect(timed).resolves.toBe('ok')
  })

  it('still fails when the socket never connects', async () => {
    jest.useFakeTimers()
    provider.synced = false
    provider.wsconnected = false
    provider.wsconnecting = false
    const pending = waitForCollabSync()
    const timed = pending.then(() => 'ok', (e: Error) => e.message)
    await jest.advanceTimersByTimeAsync(COLLAB_SYNC_IDLE_MS + 500)
    await expect(timed).resolves.toBe('Server tidak merespons')
  })

  it('fails a connected socket that never syncs, after the long bound', async () => {
    jest.useFakeTimers()
    provider.synced = false
    provider.wsconnected = true
    const pending = waitForCollabSync()
    const timed = pending.then(() => 'ok', (e: Error) => e.message)
    await jest.advanceTimersByTimeAsync(COLLAB_SYNC_CONNECTED_MS + 500)
    await expect(timed).resolves.toBe('Server tidak merespons')
  })
})
