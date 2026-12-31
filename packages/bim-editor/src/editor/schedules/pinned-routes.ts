import { useSyncExternalStore } from 'react'
import type { FormRoute, ModelState } from '@permitzip/bim-kernel'

/** A result a person kept, with the model snapshot it came from. Nothing later writes to either. */
export interface PinnedRoute {
  readonly route: FormRoute
  readonly model: ModelState
}

/** How a pinned result stands beside the live one, in words. Snapshots are compared by content: two can share a revision. */
export function pinnedStanding(pinned: PinnedRoute, live: FormRoute | null): string {
  if (!live) return 'No live result to compare with. This is what was pinned.'
  if (live.snapshot === pinned.route.snapshot) return 'Same model snapshot as the live result.'
  return 'Out of date: pinned from a different snapshot of the model. It stays as it was pinned.'
}

// Held for the session, outside the schedule, because editing the model closes it.
const pinned = new Map<string, PinnedRoute>()
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const keyOf = (modelId: string, subject: string | null | undefined) => JSON.stringify([modelId, subject ?? null])

/** The result pinned for one subject of one model (its outlet and fitting schedules share it), or null. */
export function usePinnedRoute(modelId: string, subject: string | null | undefined): PinnedRoute | null {
  const read = () => pinned.get(keyOf(modelId, subject)) ?? null
  return useSyncExternalStore(subscribe, read, read)
}

export function pinRoute(subject: string | null | undefined, pin: PinnedRoute): void {
  pinned.set(keyOf(pin.model.modelId, subject), pin)
  changed()
}

export function unpinRoute(modelId: string, subject: string | null | undefined): void {
  if (pinned.delete(keyOf(modelId, subject))) changed()
}

export function clearPinnedRoutes(): void {
  pinned.clear()
  changed()
}
