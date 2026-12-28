import { ROUTING_PIPE_HEADINGS_FEATURE, type ModelState } from '@permitzip/bim-kernel'
import { resolveRoutePoint } from '../src/editor/route-axis'
import { effectiveRouteSystem, routeSystemAngles } from '../src/editor/route-system-angles'
import type { RouteSpec } from '../src/editor/model-session'

const spec: RouteSpec = {
  domain: 'pipe', levelId: 'L1', elevationMm: 2000, riseStyle: 'vertical',
  size: { shape: 'pipe', nominalMm: 25.4, material: 'copper' },
  system: { id: 'ordinary', kind: 'domestic_cold_water' },
}
const model = { elements: {
  ordinary: { id: 'ordinary', kind: 'mep_system', systemKind: 'domestic_cold_water' },
  skew: { id: 'skew', kind: 'mep_system', systemKind: 'domestic_cold_water', design: { pipe: { planHeadings: 'any' } } },
  reset: { id: 'reset', kind: 'mep_system', systemKind: 'domestic_cold_water', design: { pipe: { planHeadings: null } } },
} } as unknown as Pick<ModelState, 'elements'>
const features = [ROUTING_PIPE_HEADINGS_FEATURE]
const raw = { x: 4000, y: 4000 * Math.tan(10 * Math.PI / 180) }

it('uses source, then target, then selected system and refuses unsupported peer policy', () => {
  expect(effectiveRouteSystem(model, spec, 'skew', 'ordinary').id).toBe('skew')
  expect(routeSystemAngles(model, spec, features, 'skew', 'ordinary').arbitraryHeadings).toBe(true)
  expect(routeSystemAngles(model, spec, features, 'ordinary', 'skew').arbitraryHeadings).not.toBe(true)
  expect(routeSystemAngles(model, spec, features, undefined, 'skew').arbitraryHeadings).toBe(true)
  expect(routeSystemAngles(model, { ...spec, system: { ...spec.system, id: 'skew' } }, features).arbitraryHeadings).toBe(true)
  expect(routeSystemAngles(model, spec, features, 'reset').arbitraryHeadings).not.toBe(true)
  expect(routeSystemAngles(model, spec, [], 'skew').arbitraryHeadings).not.toBe(true)
})

it('allows a ten degree first leg only on the opted-in system in free snap, with discrete turn limits', () => {
  const free = routeSystemAngles(model, spec, features, 'skew')
  const ordinary = routeSystemAngles(model, spec, features)
  const resolve = (legalAngles: typeof free) => resolveRoutePoint({
    prev: { x: 0, y: 0, elevationMm: 2000 }, raw, vertical: null, lock: 'free',
    shift: false, pipe: true, legalAngles, gridMm: 0,
  })
  expect(Math.abs((resolve(free)?.point.y ?? Infinity) - raw.y)).toBeLessThan(1)
  expect(resolve(ordinary)?.point.y).not.toBeCloseTo(raw.y, 5)
  expect(free.allowsAnyAngle).toBe(false)
  expect(free.turnAnglesDeg).toEqual(ordinary.turnAnglesDeg)
})
