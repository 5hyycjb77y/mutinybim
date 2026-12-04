# TLC graphs pending

The complete graphs TLC dumps for the 6 MOR-1 configurations are not here yet, and neither is TLC's receipt. They come
from `scripts/check.mjs --only MOR-1` on a machine with Java and the pinned `tla2tools.jar` (see `formal/README.md`),
and are then committed as `<case>.graph.json`, with `../results.json` and `../proof/`. Delete this file in the
same commit.

Until then the byte-for-byte gate against TLC is **not** checked for MOR-1. `__tests__/graph.test.ts` lists it as a
todo, checks the TypeScript explorer against the counts in `../cases.json` only, and fails if this file sits beside
any graph file or a receipt. STR-1 is never allowed to be pending.
