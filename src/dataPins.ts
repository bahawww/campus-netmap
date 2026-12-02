import { me } from './collab'
import type { Data, DataState } from './dataStore'
import { clampPinNote, clampPinTitle, type NewPin, type PinPatch, type SpatialPin } from './pins'
import { uid } from './uid'

interface Ctx { get: () => DataState; edit: (fn: (d: Data) => Data) => void }

export const pinOps = ({ get, edit }: Ctx) => ({
  addPin: (input: NewPin): string | null => {
    const d0 = get().data
    const b = d0?.buildings.find((x) => x.id === input.building)
    if (!d0 || !b || !b.floors.some((f) => f.level === input.level)) return null
    const id = uid('p')
    const pin: SpatialPin = {
      id,
      building: input.building,
      level: input.level,
      pt: [input.pt[0], input.pt[1]],
      title: clampPinTitle(input.title),
      note: clampPinNote(input.note ?? ''),
      status: 'open',
      author: me.name,
      createdAt: Date.now(),
      ...(input.view ? { view: input.view } : {}),
    }
    edit((d) => ({ ...d, pins: [...(d.pins ?? []), pin] }))
    return id
  },

  updatePin: (id: string, patch: PinPatch) => {
    edit((d) => {
      const pins = d.pins ?? []
      if (!pins.some((p) => p.id === id)) return d
      return {
        ...d,
        pins: pins.map((p) => {
          if (p.id !== id) return p
          const next: SpatialPin = {
            ...p,
            ...(patch.title !== undefined ? { title: clampPinTitle(patch.title, p.title) } : {}),
            ...(patch.note !== undefined ? { note: clampPinNote(patch.note) } : {}),
            ...(patch.pt !== undefined ? { pt: [patch.pt[0], patch.pt[1]] } : {}),
            ...(patch.view !== undefined ? { view: patch.view } : {}),
          }
          return next
        }),
      }
    })
  },

  resolvePin: (id: string, resolved = true) => {
    const status = resolved ? 'resolved' : 'open'
    edit((d) => {
      const pins = d.pins ?? []
      const cur = pins.find((p) => p.id === id)
      if (!cur || cur.status === status) return d
      return { ...d, pins: pins.map((p) => (p.id === id ? { ...p, status } : p)) }
    })
  },

  removePin: (id: string) => {
    edit((d) => {
      const pins = d.pins ?? []
      if (!pins.some((p) => p.id === id)) return d
      return { ...d, pins: pins.filter((p) => p.id !== id) }
    })
  },
})
