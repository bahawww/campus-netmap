/** @jest-environment @happy-dom/jest-environment */
import fc from 'fast-check'
import { buildingMatchesSite, deviceMatchesVlan, linkMatchesVlan, useMapStore } from '../../src/store'
import { applyTwinViewToStore } from '../../src/components/MapView'
import type { Building } from '../../src/types'

const BLD_SAMPLE: Building[] = [
  {
    id: 'b1',
    name: 'Gedung A',
    site: 'Polines Utama',
    center: [110.434, -7.053],
    zoom: 19,
    outline: [[110.4339, -7.0531], [110.4341, -7.0531], [110.4341, -7.0529], [110.4339, -7.0529]],
    floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3' }],
  },
  {
    id: 'b2',
    name: 'Gedung B',
    site: 'Kampus Barat',
    center: [110.436, -7.054],
    zoom: 19,
    outline: [[110.4359, -7.0541], [110.4361, -7.0541], [110.4361, -7.0539], [110.4359, -7.0539]],
    floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }],
  },
]

describe('map3dFocusSelect dan filter store', () => {
  beforeEach(() => {
    useMapStore.setState({
      buildingId: 'b1',
      level: 0,
      levels: {},
      selectedId: null,
      inspecting: false,
      focus3d: null,
      vlanFilter: null,
      siteFilter: null,
      showCoverage: false,
      showLinks: true,
    })
  })

  it('properti: applyTwinViewToStore menjaga selectedId & inspecting saat gedung dan lantai sama', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...BLD_SAMPLE),
        fc.string({ minLength: 1, maxLength: 12 }),
        fc.boolean(),
        fc.boolean(),
        (bld, devId, cov, links) => {
          const lv = bld.floors[0].level
          useMapStore.setState({
            buildingId: bld.id,
            level: lv,
            selectedId: devId,
            inspecting: true,
            showCoverage: false,
            showLinks: true,
          })
          const beforeBuilding = jest.fn()
          applyTwinViewToStore(
            { bid: bld.id, level: lv, showCoverage: cov, showLinks: links },
            BLD_SAMPLE,
            useMapStore.getState,
            beforeBuilding,
          )
          const st = useMapStore.getState()
          expect(beforeBuilding).not.toHaveBeenCalled()
          expect(st.selectedId).toBe(devId)
          expect(st.inspecting).toBe(true)
          expect(st.buildingId).toBe(bld.id)
          expect(st.level).toBe(lv)
          expect(st.showCoverage).toBe(cov)
          expect(st.showLinks).toBe(links)
        },
      ),
      { numRuns: 50 },
    )
  })

  it('applyTwinViewToStore pindah gedung dan lantai saat target berbeda', () => {
    useMapStore.setState({ buildingId: 'b1', level: 0, selectedId: 'sw-1', inspecting: true })
    const onBefore = jest.fn()
    applyTwinViewToStore({ bid: 'b1', level: 2 }, BLD_SAMPLE, useMapStore.getState, onBefore)
    expect(onBefore).not.toHaveBeenCalled()
    expect(useMapStore.getState().level).toBe(2)
    expect(useMapStore.getState().selectedId).toBeNull()
    expect(useMapStore.getState().inspecting).toBe(false)

    applyTwinViewToStore({ bid: 'b2', level: 1 }, BLD_SAMPLE, useMapStore.getState, onBefore)
    expect(onBefore).toHaveBeenCalledTimes(1)
    expect(useMapStore.getState().buildingId).toBe('b2')
    expect(useMapStore.getState().level).toBe(1)

    // Level tak ada di gedung tujuan diabaikan
    applyTwinViewToStore({ bid: 'b2', level: 99 }, BLD_SAMPLE, useMapStore.getState, onBefore)
    expect(useMapStore.getState().level).toBe(1)
  })

  it('clearFocus3d menghapus target fokus tanpa menyentuh seleksi dan seq tetap naik monoton', () => {
    useMapStore.setState({ buildingId: 'b1', level: 1, selectedId: 'ap-1', inspecting: true })
    useMapStore.getState().requestFocus3d('ap-1')
    const seq1 = useMapStore.getState().focus3d!.seq
    expect(useMapStore.getState().focus3d?.id).toBe('ap-1')

    useMapStore.getState().clearFocus3d()
    const afterClear = useMapStore.getState()
    expect(afterClear.focus3d).toBeNull()
    expect(afterClear.selectedId).toBe('ap-1')
    expect(afterClear.inspecting).toBe(true)
    expect(afterClear.buildingId).toBe('b1')
    expect(afterClear.level).toBe(1)

    useMapStore.getState().requestFocus3d('ap-2')
    const seq2 = useMapStore.getState().focus3d!.seq
    expect(seq2).toBeGreaterThan(seq1)
    expect(useMapStore.getState().focus3d?.id).toBe('ap-2')
  })

  it('properti: vlanFilter dan matcher VLAN akurat tanpa cocok substring semu', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 4094 }),
        fc.integer({ min: 1, max: 4094 }),
        (vid, otherVid) => {
          fc.pre(vid !== otherVid)
          useMapStore.getState().setVlanFilter(vid)
          expect(useMapStore.getState().vlanFilter).toBe(vid)
          expect(deviceMatchesVlan({}, null)).toBe(true)
          expect(deviceMatchesVlan({ mgmtVlan: vid }, vid)).toBe(true)
          expect(deviceMatchesVlan({ mgmtVlan: otherVid }, vid)).toBe(false)
          expect(deviceMatchesVlan({ portInfo: { '1': { vlan: `VLAN ${vid}, ${otherVid}` } } }, vid)).toBe(true)
          expect(deviceMatchesVlan({ portInfo: { '1': { vlan: `${vid}0` } } }, vid)).toBe(false)

          const matched = new Set(['d1', 'd2'])
          expect(linkMatchesVlan({ a: 'd1', b: 'd2', vlans: [vid] }, vid, matched)).toBe(true)
          expect(linkMatchesVlan({ a: 'd1', b: 'd2', vlans: [otherVid] }, vid, matched)).toBe(false)
          expect(linkMatchesVlan({ a: 'd1', b: 'd2' }, vid, matched)).toBe(true)
          expect(linkMatchesVlan({ a: 'd1', b: 'd3' }, vid, matched)).toBe(false)
        },
      ),
      { numRuns: 50 },
    )
    useMapStore.getState().setVlanFilter(null)
    expect(useMapStore.getState().vlanFilter).toBeNull()
  })

  it('properti: siteFilter dan buildingMatchesSite mencocokkan nama site dengan rapi', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 20 }), (rawSite) => {
        const site = rawSite.trim() || 'Site A'
        useMapStore.getState().setSiteFilter(site)
        expect(useMapStore.getState().siteFilter).toBe(site)
        expect(buildingMatchesSite({ site }, null)).toBe(true)
        expect(buildingMatchesSite({ site }, '')).toBe(true)
        expect(buildingMatchesSite({ site: `  ${site}  ` }, site)).toBe(true)
        expect(buildingMatchesSite({ site: `${site}-other` }, site)).toBe(false)
        expect(buildingMatchesSite({}, site)).toBe(false)
      }),
      { numRuns: 40 },
    )
    useMapStore.getState().setSiteFilter(null)
    expect(useMapStore.getState().siteFilter).toBeNull()
  })
})
