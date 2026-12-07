import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { DEFAULT_SETTINGS, type ModelState } from '@permitzip/bim-kernel'
import { DEFAULT_LINT_CONFIG, LintEngine, type Finding } from '@permitzip/bim-lint'
import { useCoordinationFrom } from '../src/editor/coordination/use-coordination'
import { ShowMotionButton } from '../src/editor/coordination/CoordinationPane'

jest.mock('../src/contracts/building-model/add-ons', () => ({
  requireAddOns: () => ({ host: { withPinnedPacks: (_model: ModelState, run: () => unknown) => run() } }),
}))

const model: ModelState = {
  modelId: 'travel-check-test',
  revision: 4 as ModelState['revision'],
  elements: {},
  connections: [],
  settings: DEFAULT_SETTINGS,
}

const motionFinding = {
  id: 'clash-motion:part-a:part-b',
  rule: 'clash-motion',
  severity: 'error',
  elementIds: ['part-a', 'part-b'],
  at: { level: 'Level 1', x_ft: 1, y_ft: 2, z_ft: 0 },
  message: 'The moving part overlaps an obstacle during travel.',
  motion: { position: 'travel', param: 'fold_q', from: 0, to: 1, states: 9, clashes: [{ from: 0.4, to: 0.6, states: 2 }], near: [], moverElementId: 'part-a', bodyId: 'leaf', depthMm: 1, depthAt: 0.5, gapMm: null, gapAt: null, missedMm: 0 },
} as Finding
const untestedMotion = { ...motionFinding, id: 'clash-motion-untested:part-a:part-b', rule: 'clash-motion-untested', motion: undefined, message: 'Part of this travel could not be checked.' } as Finding
const partElement = { id: 'part-a', kind: 'part', version: 1, authoredRev: {}, typeId: 'folding-type', values: {}, position: { x: 0, y: 0 }, rotationDeg: 0 }
const modelWithMover = { ...model, elements: { 'part-a': partElement, 'part-b': { ...partElement, id: 'part-b' } } } as unknown as ModelState

describe('explicit coordination travel check', () => {
  afterEach(() => jest.restoreAllMocks())

  it('runs the motion ruleset on a saved local model without coordination storage', async () => {
    const check = jest.spyOn(LintEngine.prototype, 'check').mockReturnValue([motionFinding, untestedMotion])
    const { result } = renderHook(() => useCoordinationFrom(undefined, 'project', model.modelId, model, model))

    await act(async () => result.current.checkTravel())

    await waitFor(() => expect(result.current.travelCheck.status).toBe('ready'))
    expect(result.current.travelCheck).toMatchObject({ status: 'ready', model, scope: 'Local model only · linked models unavailable', findings: [motionFinding, untestedMotion] })
    if (result.current.travelCheck.status === 'ready') expect(result.current.travelCheck.unavailable.some((rule) => rule.reason.includes('no part type in the model has a travel'))).toBe(true)
    expect(check).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ ...DEFAULT_LINT_CONFIG, ruleset: 'coordination' }), includeAccepted: true }))
  })

  it('passes the exact checked snapshot to Show me only for findings with a measured contact', () => {
    const onShowMotion = jest.fn()
    const view = render(<ShowMotionButton finding={motionFinding} checkedModel={modelWithMover} onShowMotion={onShowMotion} />)
    fireEvent.click(screen.getByTestId('coordination-show-motion'))
    expect(onShowMotion).toHaveBeenCalledWith(motionFinding, modelWithMover)
    view.rerender(<ShowMotionButton finding={untestedMotion} checkedModel={modelWithMover} onShowMotion={onShowMotion} />)
    expect(screen.queryByTestId('coordination-show-motion')).not.toBeInTheDocument()
    view.rerender(<ShowMotionButton finding={{ ...motionFinding, rule: 'clash-motion-near', motion: { ...motionFinding.motion!, clashes: [] } }} checkedModel={modelWithMover} onShowMotion={onShowMotion} />)
    expect(screen.queryByTestId('coordination-show-motion')).not.toBeInTheDocument()
    view.rerender(<ShowMotionButton finding={{ ...motionFinding, elementIds: ['part-a'], linked: [{ modelId: 'linked', globalId: 'g1', name: 'Linked obstacle', ifcClass: 'IfcDoor' }] }} checkedModel={modelWithMover} onShowMotion={onShowMotion} />)
    expect(screen.queryByTestId('coordination-show-motion')).not.toBeInTheDocument()
  })

  it('invalidates a finished travel check when the confirmed snapshot changes', async () => {
    jest.spyOn(LintEngine.prototype, 'check').mockReturnValue([])
    const { result, rerender } = renderHook(({ saved }: { saved: ModelState }) => useCoordinationFrom(undefined, 'project', saved.modelId, model, saved), { initialProps: { saved: model } })
    await act(async () => result.current.checkTravel())
    await waitFor(() => expect(result.current.travelCheck.status).toBe('ready'))

    rerender({ saved: { ...model, revision: 5 as ModelState['revision'] } })
    await waitFor(() => expect(result.current.travelCheck.status).toBe('idle'))
  })
})
