import fc from 'fast-check'
import { resolvePick, type PickFeature, type PickInput } from '../../src/components/mapPick'
import type { Tool } from '../../src/editorStore'

const ALL_TOOLS: Tool[] = ['select', 'rect', 'poly', 'void', 'stair', 'door', 'device', 'link', 'split', 'ruler', 'brect', 'bpoly']

function mkInput(over: Partial<PickInput> = {}): PickInput {
  return {
    feats: [],
    twin: null,
    cable: () => null,
    purpose: 'click',
    editing: false,
    tool: 'select',
    sim: false,
    show3d: false,
    overview: false,
    bmode: false,
    buildingId: 'b1',
    level: 0,
    selectedIds: [],
    showLinks: true,
    ...over,
  }
}

describe('mapPickVisibility invariants', () => {
  it('far guard menolak indoor links-hit (bb: false) di mode Sim tetapi tetap menerima backbone (bb: true)', () => {
    const indoor: PickFeature = { layer: { id: 'links-hit' }, properties: { id: 'l-in', bb: false } }
    const backbone: PickFeature = { layer: { id: 'links-hit' }, properties: { id: 'l-bb', bb: true } }

    expect(resolvePick(mkInput({ sim: true, far: true, feats: [indoor] }))).toEqual({
      kind: 'none', id: null, level: null, building: null,
    })
    expect(resolvePick(mkInput({ sim: true, far: true, feats: [indoor, backbone] }))).toEqual({
      kind: 'cable', id: 'l-bb', level: null, building: null,
    })
    expect(resolvePick(mkInput({ sim: true, far: false, feats: [indoor] }))).toEqual({
      kind: 'cable', id: 'l-in', level: null, building: null,
    })
  })

  it('far guard menolak device di mode Sim baik 2D maupun 3D', () => {
    const devFeat: PickFeature = { layer: { id: 'devices-hit' }, properties: { id: 'sw-1', building: 'b1', level: 0 } }
    expect(resolvePick(mkInput({ sim: true, far: true, feats: [devFeat] }))).toEqual({
      kind: 'none', id: null, level: null, building: null,
    })
    expect(resolvePick(mkInput({ sim: true, far: true, show3d: true, twin: { kind: 'device', id: 'sw-1', level: 0 } }))).toEqual({
      kind: 'none', id: null, level: null, building: null,
    })
  })

  it('cables3d tidak dipilih di depan massing overview yang pekat pada click maupun hover', () => {
    const mass: PickFeature = { layer: { id: 'bld-3d-mass' }, properties: { id: 'b2', level: 0 } }
    const cable = jest.fn(() => 'c-hidden')

    expect(resolvePick(mkInput({ show3d: true, overview: true, feats: [mass], cable }))).toEqual({
      kind: 'mass', id: 'b2', level: 0, building: 'b2',
    })
    expect(cable).not.toHaveBeenCalled()

    expect(resolvePick(mkInput({ purpose: 'hover', show3d: true, overview: true, feats: [mass], cable }))).toEqual({
      kind: 'none', id: null, level: null, building: null,
    })
    expect(cable).not.toHaveBeenCalled()
  })

  it('properti: layer kabel tersembunyi (showLinks=false) tidak pernah menghasilkan target cable atau memanggil cable()', () => {
    const featArb = fc.oneof(
      fc.constant<PickFeature>({ layer: { id: 'links-hit' }, properties: { id: 'l-in', bb: false } }),
      fc.constant<PickFeature>({ layer: { id: 'links-hit' }, properties: { id: 'l-bb', bb: true } }),
      fc.constant<PickFeature>({ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }),
      fc.constant<PickFeature>({ layer: { id: 'bld-3d-mass' }, properties: { id: 'b2', level: 0 } }),
    )
    fc.assert(
      fc.property(
        fc.constantFrom<'click' | 'grab' | 'hover'>('click', 'grab', 'hover'),
        fc.boolean(),
        fc.constantFrom(...ALL_TOOLS),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.array(featArb, { maxLength: 4 }),
        (purpose, editing, tool, sim, show3d, overview, far, feats) => {
          const cable = jest.fn(() => 'c-3d')
          const res = resolvePick(mkInput({
            purpose,
            editing,
            tool,
            sim: sim && !editing,
            show3d,
            overview,
            far,
            showLinks: false,
            selectedIds: ['l-in', 'l-bb'],
            feats,
            cable,
          }))
          expect(res.kind).not.toBe('cable')
          expect(cable).not.toHaveBeenCalled()
        },
      ),
      { numRuns: 200 },
    )
  })
})
