import type { Revision } from '@permitzip/bim-kernel'
import type { HollowMetalWallChange } from '@permitzip/bim-pack-architecture'
import { PROTOCOL_FEATURES } from '@permitzip/bim-sync'

/** The authority must promise to reject a stale plan, including one that arrived after another session's edit. */
export const WALL_PULL_NEEDS_REVISION = 'This model server cannot check a wall edit against its saved revision. Update or reconnect before changing it here.'
export const wallPullChecksRevision = (features: readonly string[] | undefined): boolean => features?.includes(PROTOCOL_FEATURES.exactBatchRevision) === true

export function pinWalkWallPull(change: HollowMetalWallChange, revision: Revision, features: readonly string[] | undefined): HollowMetalWallChange {
  if (!wallPullChecksRevision(features)) return { ok: false, problems: [WALL_PULL_NEEDS_REVISION] }
  return change.ok ? { ...change, command: { ...change.command, expectedRevision: revision } } : change
}
