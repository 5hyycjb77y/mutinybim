# TLC graphs pending

TLC's receipt for the 8 DLY-1 configurations is not here yet. It comes from `scripts/check.mjs --only DLY-1` on a
machine with Java and the pinned `tla2tools.jar` (see `formal/README.md`), and is then committed as `../results.json`
with `../proof/` and the eight canonical graphs in this folder (each about 21 to 120 KB, under the file limit in
`scripts/tlc-graph.mjs`). Delete this file in the same commit.

The same run is where TLC checks `EventuallyReleased` (liveness under weak fairness of `Tick`) on `design.cfg` and
`no-nuisance.cfg`. The explorer checks no liveness, so until then the liveness verdict in `../cases.json` is the
expected one, bound to the explorer's graph hash only.

Until then the gate against TLC is **not** checked for DLY-1. `__tests__/graph.test.ts` lists it as a todo, checks the
TypeScript explorer against the counts in `../cases.json` only, and fails if this file sits beside any graph file or a
receipt.
