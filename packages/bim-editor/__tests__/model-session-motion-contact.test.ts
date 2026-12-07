import { refineMotionContact } from '@permitzip/bim-lint'
import type { ModelState, PartInstance } from '@permitzip/bim-kernel'
import type { Finding } from '@permitzip/bim-lint'
import { ModelSession } from '../src/editor/model-session'

jest.mock('@permitzip/bim-lint', () => ({
  refineMotionContact: jest.fn(),
}))

const refine = jest.mocked(refineMotionContact)

function fixture() {
  const part = {
    id: 'fd-1', kind: 'part', values: { fold_q: 0.1, locked: true }, positionId: 'flat',
  } as unknown as PartInstance
  const obstacle = { id: 'stop-1', kind: 'part', values: {} }
  const model = {
    modelId: 'm', revision: 7, elements: { 'fd-1': part, 'stop-1': obstacle },
    connections: [], settings: {},
  } as unknown as ModelState
  const viewer = {
    frameElements: jest.fn(async (_ids: readonly string[], _animate: boolean) => true),
    setPositionPreview: jest.fn((_id: string, _pose: unknown) => null),
    selectElement: jest.fn(async (_id: string | null) => undefined),
  }
  const events = { onMotionContact: jest.fn(), onActivity: jest.fn() }
  const session = Object.assign(Object.create(ModelSession.prototype), {
    viewer, view: model, accepted: model, preview: null, disposed: false, selectedId: 'fd-1',
    motionContact: null, motionContactToken: 0, motionContactPendingPartId: null,
    events, flushNudge: jest.fn(), setGroup: jest.fn(), preHighlight: null,
  }) as unknown as ModelSession
  const raw = session as any
  raw.selectElement = jest.fn(async (id: string | null) => { raw.selectedId = id })
  refine.mockReturnValue({
    status: 'resolved', moverElementId: 'fd-1', otherElementId: 'stop-1', positionId: 'open',
    param: 'fold_q', value: 0.3102447, reportAs: 'fold_deg', reportValue: 27.922027,
    bracket: { before: 0.31024, after: 0.31025 }, toleranceDriver: 0.00001, coarseStepDriver: 0.001,
    geometryDetail: 'medium', bodyId: 'leaf',
  })
  const finding = { id: 'clash', rule: 'clash-motion', elementIds: ['fd-1', 'stop-1'], motion: { from: 0.1, to: 1 } } as unknown as Finding
  return { session, model, viewer, events, finding }
}

describe('ModelSession motion contact replay', () => {
  beforeEach(() => {
    jest.restoreAllMocks()
    refine.mockReturnValue({
      status: 'resolved', moverElementId: 'fd-1', otherElementId: 'stop-1', positionId: 'open',
      param: 'fold_q', value: 0.3102447, reportAs: 'fold_deg', reportValue: 27.922027,
      bracket: { before: 0.31024, after: 0.31025 }, toleranceDriver: 0.00001, coarseStepDriver: 0.001,
      geometryDetail: 'medium', bodyId: 'leaf',
    })
  })

  it('frames both parts, animates only a render preview to the solved contact, and never submits', async () => {
    const { session, model, viewer, events, finding } = fixture()
    const frames: FrameRequestCallback[] = []
    jest.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList)
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { frames.push(cb); return frames.length })
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined)

    expect(await session.showMotionContact(finding, model)).toBeNull()
    expect(refine).toHaveBeenCalledWith(model, finding)
    expect(viewer.frameElements).toHaveBeenCalledWith(['fd-1', 'stop-1'], true)
    expect(viewer.setPositionPreview).toHaveBeenNthCalledWith(1, 'fd-1', { values: { fold_q: 0.1, locked: true }, positionId: 'open' })
    expect(events.onMotionContact).toHaveBeenLastCalledWith({ phase: 'playing', partId: 'fd-1', param: 'fold_q', value: 0.1 })

    const started = (session as unknown as { motionContact: { startedAt: number } }).motionContact.startedAt
    frames.shift()?.(started + 900)
    expect(viewer.setPositionPreview).toHaveBeenLastCalledWith('fd-1', { values: { fold_q: 0.3102447, locked: true }, positionId: 'open' })
    expect(events.onMotionContact).toHaveBeenLastCalledWith({ phase: 'contact', partId: 'fd-1', param: 'fold_q', value: 0.3102447 })
  })

  it('uses the solved pose directly when reduced motion is requested', async () => {
    const { session, model, viewer, events, finding } = fixture()
    jest.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    expect(await session.showMotionContact(finding, model)).toBeNull()
    expect(viewer.setPositionPreview).toHaveBeenCalledTimes(2)
    expect(viewer.setPositionPreview).toHaveBeenLastCalledWith('fd-1', { values: { fold_q: 0.3102447, locked: true }, positionId: 'open' })
    expect(events.onMotionContact).toHaveBeenNthCalledWith(1, { phase: 'playing', partId: 'fd-1', param: 'fold_q', value: 0.1 })
    expect(events.onMotionContact).toHaveBeenNthCalledWith(2, { phase: 'contact', partId: 'fd-1', param: 'fold_q', value: 0.3102447 })
  })

  it('plays a descending travel from its declared start toward the solved stop', async () => {
    const { session, model, viewer, finding } = fixture()
    const descending = { ...finding, motion: { ...finding.motion, from: 0.9, to: 0.1 } } as Finding
    refine.mockReturnValue({
      status: 'resolved', moverElementId: 'fd-1', otherElementId: 'stop-1', positionId: 'open',
      param: 'fold_q', value: 0.4, reportAs: 'fold_deg', reportValue: 36,
      bracket: { before: 0.40001, after: 0.4 }, toleranceDriver: 0.00001, coarseStepDriver: 0.001,
      geometryDetail: 'medium', bodyId: 'leaf',
    })
    jest.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    expect(await session.showMotionContact(descending, model)).toBeNull()
    expect(viewer.setPositionPreview).toHaveBeenNthCalledWith(1, 'fd-1', { values: { fold_q: 0.9, locked: true }, positionId: 'open' })
    expect(viewer.setPositionPreview).toHaveBeenNthCalledWith(2, 'fd-1', { values: { fold_q: 0.4, locked: true }, positionId: 'open' })
  })

  it('clears only its own mover and notifies the inspector when cancelled', async () => {
    const { session, model, viewer, events, finding } = fixture()
    jest.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)
    await session.showMotionContact(finding, model)
    session.clearMotionContact('other-door')
    expect(viewer.setPositionPreview).toHaveBeenCalledTimes(2)
    session.clearMotionContact('fd-1')
    expect(viewer.setPositionPreview).toHaveBeenLastCalledWith('fd-1', null)
    expect(events.onMotionContact).toHaveBeenLastCalledWith(null)
  })

  it('refuses a stale checked snapshot before selecting or drawing anything', async () => {
    const { session, model, viewer, finding } = fixture()
    ;(session as any).accepted = { ...model, elements: { ...model.elements } }
    expect(await session.showMotionContact(finding, model)).toMatch(/model changed/i)
    expect(viewer.selectElement).not.toHaveBeenCalled()
    expect(viewer.setPositionPreview).not.toHaveBeenCalled()
  })

  it('keeps a newer same-mover request alive across stale awaits and another inspector cleanup', async () => {
    const { session, model, viewer, finding } = fixture()
    const resolveFrames: Array<(value: boolean) => void> = []
    viewer.frameElements.mockImplementation(() => new Promise((resolve) => resolveFrames.push(resolve)))
    jest.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList)

    const first = session.showMotionContact(finding, model)
    await Promise.resolve()
    await Promise.resolve()
    const second = session.showMotionContact(finding, model)
    await Promise.resolve()
    await Promise.resolve()
    expect(resolveFrames).toHaveLength(2)

    session.previewPartPosition('previous-mover', null)
    const nullMoverCallsBeforeStaleResolve = viewer.setPositionPreview.mock.calls.filter((call) => call[1] === null).length
    resolveFrames[0]?.(true)
    await expect(first).resolves.toMatch(/selection or model changed/i)
    expect(viewer.setPositionPreview.mock.calls.filter((call) => call[1] === null)).toHaveLength(nullMoverCallsBeforeStaleResolve)

    resolveFrames[1]?.(true)
    await expect(second).resolves.toBeNull()
    expect(viewer.setPositionPreview).toHaveBeenLastCalledWith('fd-1', { values: { fold_q: 0.3102447, locked: true }, positionId: 'open' })
  })
})
