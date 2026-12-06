# TLC graphs pending

TLC's receipt for the 6 MAG-1 configurations is not here yet. It comes from `scripts/check.mjs --only MAG-1` on a
machine with Java and the pinned `tla2tools.jar` (see `formal/README.md`), and is then committed as `../results.json`
with `../proof/`. Delete this file in the same commit.

Every MAG-1 graph is larger than the file limit in `scripts/tlc-graph.mjs` (about 6.4 MB for the 35,184-state
configurations and 1.3 MB for `unequal-timers`), so none is committed as a file: the receipt pins each one by the
SHA-256 of TLC's canonical graph and of its repeated-edge list, and the gate compares those with the explorer's.

Until then the gate against TLC is **not** checked for MAG-1. `__tests__/graph.test.ts` lists it as a todo, checks the
TypeScript explorer against the counts in `../cases.json` only, and fails if this file sits beside any graph file or a
receipt.
