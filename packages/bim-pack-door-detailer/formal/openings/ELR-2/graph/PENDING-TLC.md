# TLC graphs pending

TLC's receipt for the 7 ELR-2 configurations is not here yet. It comes from `scripts/check.mjs --only ELR-2` on a
machine with Java and the pinned `tla2tools.jar` (see `formal/README.md`), and is then committed as `../results.json`
with `../proof/` and the seven canonical graphs in this folder (each about 9 to 120 KB, under the file limit in
`scripts/tlc-graph.mjs`). Delete this file in the same commit.

Until then the gate against TLC is **not** checked for ELR-2. `__tests__/graph.test.ts` lists it as a todo, checks the
TypeScript explorer against the counts in `../cases.json` only, and fails if this file sits beside any graph file or a
receipt.
