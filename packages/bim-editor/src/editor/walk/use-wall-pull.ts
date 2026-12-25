import { useEffect, useState } from 'react'
import type { HollowMetalWallChange } from '@permitzip/bim-pack-architecture'
import type { ModelViewer3D } from '@permitzip/bim-viewer-3d'
import type { SubmitCommand } from '../views-sheets/types'

/** How a walk edits the model. Only an editor's page has one, and only for someone who may edit. */
export interface WalkEdit {
  /** One edit that makes a wall this thick, with what follows it, worked out from the model as this page has it now. Or why not. */
  wall(wallId: string, thicknessMm: number): HollowMetalWallChange
  /** The editor's own way to send an edit. Returns why it wasn't sent. `settled` hears null once the server has it, or why it doesn't. */
  submit(command: Parameters<SubmitCommand>[0], label: string, settled: (refused: string | null) => void): string | null
}

const READY = 'Hold and pull toward you, or press + and −, to change this wall'
const PULLING = 'Pull or push. Let go to save it, Esc to leave it as it was.'
const WAIT = 'Still saving the last change. Try again in a moment.'
const SAVED_MS = 6000
const REFUSED_MS = 9000
const DROPPED_MS = 3000

/** Lets a walker change the wall under their finger. Returns what to tell them about it, "" for nothing. */
export function useWallPull(viewer: ModelViewer3D, edit: WalkEdit | null): string {
  const [said, setSaid] = useState('')
  useEffect(() => {
    if (!edit || !viewer.startWallPull) return
    let saving = false
    let holding = false
    let over = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const rest = () => {
      clearTimeout(timer)
      timer = undefined
      setSaid(holding ? PULLING : viewer.touchedWall() ? READY : '')
    }
    const say = (text: string, ms?: number) => {
      if (over) return
      clearTimeout(timer)
      timer = ms === undefined ? undefined : setTimeout(rest, ms)
      setSaid(text)
    }
    const stop = viewer.startWallPull({
      // The next change is worked out from this one, so it waits to hear that this one held.
      refuses(wallId, thicknessMm) {
        if (saving) return WAIT
        const change = edit.wall(wallId, thicknessMm)
        return change.ok ? null : change.problems.join(' ')
      },
      pulling(problem) {
        holding = true
        say(problem ?? PULLING)
      },
      dropped(why) {
        holding = false
        if (saving) say(WAIT)
        else if (why === null) rest()
        else say(why, DROPPED_MS)
      },
      edit(wallId, thicknessMm) {
        holding = false
        if (saving) return say(WAIT)
        const change = edit.wall(wallId, thicknessMm)
        if (!change.ok) return say(change.problems.join(' '), REFUSED_MS)
        const label = change.command.label ?? 'Wall thickness'
        const unsent = edit.submit(change.command, label, (refused) => {
          saving = false
          say(refused === null ? `Saved. ${label}. Ctrl+Z puts it back.` : `Not saved. ${refused}`, refused === null ? SAVED_MS : REFUSED_MS)
        })
        if (unsent !== null) return say(`Not saved. ${unsent}`, REFUSED_MS)
        saving = true
        say(`Saving. ${label}.`)
      },
    })
    const unhear = viewer.onWallTouch(() => { if (!saving && !holding && timer === undefined) rest() })
    rest()
    return () => {
      over = true
      clearTimeout(timer)
      unhear()
      stop()
      setSaid('')
    }
  }, [viewer, edit])
  return said
}
