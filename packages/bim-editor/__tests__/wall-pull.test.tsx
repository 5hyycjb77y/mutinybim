/** Changing a wall from the walk: who may, that it is one edit, and that "saved" waits for the server. */
import { act, render, screen } from '@testing-library/react'
import type { ModelState } from '@permitzip/bim-kernel'
import { hollowMetalWallChange } from '@permitzip/bim-pack-architecture'
import type { ModelViewer3D, WallEditor } from '@permitzip/bim-viewer-3d'
import { ModelSession, type Settled } from '../src/editor/model-session'
import type { WalkEdit } from '../src/editor/walk/use-wall-pull'
import { useWalk } from '../src/editor/walk/use-walk'
import { WalkShell } from '../src/editor/walk/WalkShell'
import { TooltipProvider } from '../src/ui/tooltip'

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

const nothing = () => undefined
const me = { id: 'ana', name: 'Ana' }
const model = (more: object = {}) => ({ elements: { w: { id: 'w', kind: 'wall', thickness: 124, start: { x: 0, y: 0 }, end: { x: 5000, y: 0 }, values: {}, ...more } }, settings: { unitSystem: 'metric' } }) as unknown as ModelState

function page(wallIs: object = {}) {
  let editor: WallEditor | null = null
  let touched: { wallId: string } | null = null
  let hear: () => void = nothing
  const stop = jest.fn(() => { editor = null })
  const viewer = {
    gameWalking: () => true, onGameWalkChange: () => nothing, onGameFlightChange: () => nothing, walking: () => false, setGameWalk: jest.fn(), setGameWalkProfile: nothing,
    startWalkUse: () => nothing, startWalkCourse: () => nothing, walkSpeed: () => 1, onWalkSpeedChange: () => nothing, avatarChoices: () => [],
    startWallPull: jest.fn((given: WallEditor) => { editor = given; return stop }),
    touchedWall: () => touched, onWallTouch: (listen: () => void) => { hear = listen; return nothing },
  }
  const sent: Parameters<WalkEdit['submit']>[] = []
  const submit = jest.fn((...asked: Parameters<WalkEdit['submit']>): string | null => { sent.push(asked); return null })
  const edit: WalkEdit = { wall: (id, mm) => hollowMetalWallChange(model(wallIs), id, mm), submit }
  const Page = ({ edit }: { edit?: WalkEdit | null }) => {
    const walk = useWalk({ viewer: viewer as unknown as ModelViewer3D, me, view: null, ready: true, showModel: nothing, session: null, branch: null, online: true, denied: false, joinOnOpen: false, onJoined: nothing })
    return <TooltipProvider><WalkShell walk={walk} shown units="metric" {...(edit !== undefined ? { edit } : {})} /></TooltipProvider>
  }
  return {
    viewer, stop, sent, submit, edit, Page,
    editor: () => { if (!editor) throw new Error('nobody may edit'); return editor },
    touch: (on: boolean) => act(() => { touched = on ? { wallId: 'w' } : null; hear() }),
    said: () => screen.queryByTestId('walk-use-hint')?.textContent ?? '',
  }
}

beforeEach(() => { jest.useFakeTimers() })
afterEach(() => { jest.useRealTimers() })

it('gives the walk no way to edit for a guest or a viewer, and takes it back with the right to edit', () => {
  const { viewer, stop, edit, Page, touch, said } = page()
  const guest = render(<Page />)
  touch(true)
  expect(said()).toBe('')
  guest.rerender(<Page edit={null} />)
  expect(viewer.startWallPull).not.toHaveBeenCalled()
  guest.rerender(<Page edit={edit} />)
  expect(viewer.startWallPull).toHaveBeenCalledTimes(1)
  expect(said()).toMatch(/change this wall/)
  guest.rerender(<Page edit={null} />)
  expect(stop).toHaveBeenCalledTimes(1)
  expect(said()).toBe('')
})

it('sends one edit, and says saved only when the server has it', () => {
  const { edit, Page, editor, touch, said, sent } = page()
  render(<Page edit={edit} />)
  touch(true)
  act(() => editor().edit('w', 134))
  expect(sent).toHaveLength(1)
  expect(sent[0]?.[0]).toEqual({ type: 'batch_edits', label: 'Wall to 134 mm', commands: [{ type: 'set_element_thickness', elementIds: ['w'], thicknessMm: 134 }] })
  expect(said()).toBe('Saving. Wall to 134 mm.')
  // The next one is worked out from this one, so it waits.
  act(() => editor().edit('w', 144))
  act(() => { jest.advanceTimersByTime(60_000) })
  expect(sent).toHaveLength(1)
  expect(said()).toMatch(/^Still saving/)
  expect(editor().refuses('w', 144)).toMatch(/^Still saving/)
  act(() => sent[0]?.[2](null))
  expect(said()).toBe('Saved. Wall to 134 mm. Ctrl+Z puts it back.')
  act(() => { jest.advanceTimersByTime(10_000) })
  expect(said()).toMatch(/change this wall/)
  touch(false)
  expect(said()).toBe('')
  act(() => editor().edit('w', 144))
  expect(sent).toHaveLength(2)
})

it('says why in words when it is refused, here or by the server', () => {
  const layered = page({ typeId: 'type-1' })
  const first = render(<layered.Page edit={layered.edit} />)
  act(() => layered.editor().edit('w', 134))
  expect(layered.sent).toEqual([])
  expect(layered.said()).toBe("This wall's thickness comes from its type. Change the type, or take the wall off it first.")
  first.unmount()
  const { edit, Page, editor, said, sent, submit } = page()
  render(<Page edit={edit} />)
  act(() => editor().edit('w', 134))
  act(() => sent[0]?.[2]('This wall is locked.'))
  expect(said()).toBe('Not saved. This wall is locked.')
  submit.mockReturnValueOnce('You are offline.')
  act(() => editor().edit('w', 134))
  expect(said()).toBe('Not saved. You are offline.')
})

it('sends nothing while they pull, for a size it refuses, or for a pull they drop', () => {
  const { edit, Page, editor, touch, said, sent } = page()
  render(<Page edit={edit} />)
  touch(true)
  act(() => editor().pulling(null))
  expect(said()).toMatch(/^Pull or push/)
  const why = editor().refuses('w', 20_000)
  expect(why).toMatch(/no more than 10 m/)
  expect(editor().refuses('w', 190)).toBeNull()
  act(() => editor().pulling(why))
  expect(said()).toBe(why)
  act(() => editor().edit('w', 20_000))
  expect(said()).toBe(why)
  act(() => editor().pulling(null))
  act(() => editor().dropped('Left as it was.'))
  expect(said()).toBe('Left as it was.')
  act(() => { jest.advanceTimersByTime(5000) })
  expect(said()).toMatch(/change this wall/)
  expect(sent).toEqual([])
})

it('hears from the session once how its edit ended, whoever answers', () => {
  let n = 0
  const session = new ModelSession(document.createElement('div'), { id: 'ana', name: 'Ana', kind: 'human' }, { onRefused: nothing, onActivity: nothing } as unknown as ConstructorParameters<typeof ModelSession>[2], async () => null)
  Object.assign(session, {
    kernel: { isViewCommand: () => false, isBlockCommand: () => false }, client: { view: () => null, branch: () => null, submit: () => ({ ok: true, request: { idempotencyKey: `k${++n}` } }) },
  })
  const heard: (string | null)[] = []
  const settled: Settled = (refused) => heard.push(refused)
  const command = { type: 'set_element_thickness', elementIds: ['w'], thicknessMm: 134 } as unknown as Parameters<ModelSession['submitCommand']>[0]
  expect(session.submitCommand(command, 'Wall', settled)).toBeNull()
  expect(session.submitCommand(command, 'Wall', settled)).toBeNull()
  expect(heard).toEqual([])
  session['settleOutcome']({ idempotencyKey: 'k2', actor: { id: 'ana' }, command } as unknown as Parameters<ModelSession['settleOutcome']>[0], { status: 'rejected', error: { code: 'locked', message: 'This wall is locked.', elementIds: [] } })
  session['tellSettled']('k2', null)
  expect(heard).toEqual(['This wall is locked.'])
  session['tellSettled']('k1', null)
  session['tellSettled']('k1', null)
  expect(heard).toEqual(['This wall is locked.', null])
})
