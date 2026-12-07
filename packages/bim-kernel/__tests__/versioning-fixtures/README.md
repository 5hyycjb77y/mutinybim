# Versioning fixtures: renumbered hosts, a real Connection, and the override list

Cases for the rebase (`rebaseCommands`) and the merge (`threeWayMerge`, `mergeConnections`, `landMergePart`). Every
model comes from real commands, and each test pins today's result on upstream main `00bc2a0e`. The result we'd want
is an `it.failing` test: flip it to `it` when the fix lands.

```bash
node node_modules/jest/bin/jest.js packages/bim-kernel/__tests__/versioning-fixtures \
  packages/bim-kernel/__tests__/zz-merge-probe-renumbered-host.test.ts
```

## In short

- **Merge:** a branch's duct takeoff on a trunk piece that Main moved, rebuilt or split no longer conflicts. The
  host is auto-merged (Main's geometry, plus the branch's `branches` list), and only the landing (`checkEdit`) refuses it.
- **Rebase:** a replay by id is refused after a split or a rebuild, and follows a drag. On C2 it says `rebased`, with
  the tap 20 ft from where it was drawn, and `validateModel` is clean (#638).
- **Override list:** it turns C2's `rebased` into a conflict, and a harmless rebase still passes.

## Cases

The takeoff cases share one setup: a 14"x10" trunk, and a branch whose `route_run` takes off from `trunk-s2`.

| Case | Test | Today | Wanted |
|---|---|---|---|
| Main deletes the host | `rebase-renumbered-host` | Rebase: conflict. Merge: conflict, `deleted_on_main` | as today |
| Main splits the host | same | Rebase: conflict (`outside_host`). Merge: auto-merged; landing refuses | rebased, host re-found as `sp-s1` |
| Main rebuilds the trunk; `trunk-s2` is now the next leg along | same | Rebase: conflict (has to leave from its side). Merge: auto-merged; landing refuses | rebased, host re-found as `trunk-s1` |
| Main drags the host 2 ft | same | Rebase: rebased; the tap follows the leg | a reviewer's call: an override entry accepts it |
| C2: serpentine rebuilt; `trunk-s2` is a parallel leg 20 ft away | same | Rebase: **rebased, tap 20 ft off, model clean**. Merge: auto-merged; landing refuses | conflict: nothing is under the drawn point |
| Station 9 d03 / d01, from the real chain | `station9-d03` | Rebase: conflict, the same words step 09 was refused with. Merge: auto-merged; landing refuses | rebased, host re-found as `d03-s1` |
| A Connection whose other end Main changed | `connection-target-changed` | No conflict; the connection is added; lands clean | an end Main changed is at least named |
| The same, with that end removed (control) | same | Connection conflict | as today |
| Merge only: delete, drag, rebuild, split, old main against new | `../zz-merge-probe-renumbered-host` | On `4e1f8fff` each was a conflict on the host; on `00bc2a0e` only delete is | |

- **C2 is invisible in the diffs.** `originalDiff` and `rebasedDiff` name the same ids, and the same modified field
  (`trunk-s2.branches`). The move is inside the added records: the tap's `position` and `host.side`, and the duct's `start`.
- **The merge leans on the landing.** `branches` is not in `GRAPH_COUPLING_MERGE_KEYS`, so a takeoff and a geometry
  change on the same piece merge field by field. Adding it would restore the host conflict (a suggestion, not run).
- **No kernel command adds a Connection today.** Undo puts back what a delete cut, so that is how the Connection case's
  branch adds one. Main can't reuse a removed id for another element of those kinds: undo restores the same record.

## The override list (`override-check.ts`)

The pattern comes from Station 9's heavy chain at `c4b03d6c`: `expected.json:43-93` lists each element an engine change
rebuilds differently, with the fields that may differ and a reason. `run-chain.mts` fails on any unlisted difference,
and on a listed element that no longer differs (stale).

- `checkOverrides(expected, actual, entries)`: an entry is `{ elementId, fields, reason }`. The check fails on a field
  no entry lists, and on an entry whose element differs in none of its fields. `values` open one level as `values.<key>`.
- `checkRebase(base, head, result, entries)`: it compares what the commands did on the base with what they did on the
  new head, for every element either run touched. A `rebased` result with an unexplained difference becomes `conflict`.

| Run on | Entries | Result |
|---|---|---|
| C2 | none | conflict: `br-f1` host, ports, position; `br-s1` start |
| C2 | the drag's entries | conflict: `br-f1` host (the side flip) |
| drag | position, ports, start, each with a reason | rebased |
| harmless (Main adds an unrelated run) | none | rebased |
| harmless | the drag's entries | conflict: stale entries |
