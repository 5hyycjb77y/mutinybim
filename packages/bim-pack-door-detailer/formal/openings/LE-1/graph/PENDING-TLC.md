# TLC graphs pending

TLC's receipt for the 13 LE-1 configurations is not here yet. It comes from `scripts/check.mjs --only LE-1` on a
machine with Java and the pinned `tla2tools.jar` (see `formal/README.md`), and is then committed as `../results.json`
with `../proof/` and nine canonical graphs in this folder (each about 385 to 461 KB, under the file limit in
`scripts/tlc-graph.mjs`). The other four (`short-entry-hold`, `outside-to-rex`, `fire-to-sequencer` and `native-gate`,
about 659 to 979 KB) are over the limit: the receipt pins them by hash, with no file. Delete this file in the same
commit.

Four of the thirteen (`edge-wait`, `timer-or-confirm`, `native-gate` and `ack-wait`) are added here, one per competing
wait mode, so that every wait-mode branch of the port is under the gate; the earlier project's LE-1 had nine cases.

Until then the gate against TLC is **not** checked for LE-1. `__tests__/graph.test.ts` lists it as a todo, checks the
TypeScript explorer against the counts in `../cases.json` only, and fails if this file sits beside any graph file or a
receipt.
