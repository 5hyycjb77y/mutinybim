# TLC graphs pending

The complete graphs TLC dumps for the five STR-1 configurations are not here yet. They are produced by
`scripts/check.mjs` on a machine with Java and the pinned `tla2tools.jar` (see `formal/README.md`), then committed as
`<case>.graph.json` with `../results.json` and `../proof/`. When they land, this file is deleted in the same commit.

Until then `__tests__/graph.test.ts` checks the TypeScript explorer against the counts in `../cases.json` only, and
says so in its test names. It fails if this file and any graph file are both present, or both absent.
