# TLC graphs pending

TLC's receipt for the 10 ELR-1 configurations is not here yet. It comes from `scripts/check.mjs --only ELR-1` on a
machine with Java and the pinned `tla2tools.jar` (see `formal/README.md`), and is then committed as `../results.json`
with `../proof/` and six canonical graphs in this folder (each about 137 to 511 KB, under the file limit in
`scripts/tlc-graph.mjs`). The other four (`early-monitor`, `ept-open-at-start`, `ept-opens-during-motion` and
`lock-power-loss-in-motion`, about 581 to 947 KB) are over the limit: the receipt pins them by hash, with no file.
Delete this file in the same commit.

Until then the gate against TLC is **not** checked for ELR-1. `__tests__/graph.test.ts` lists it as a todo, checks the
TypeScript explorer against the counts in `../cases.json` only, and fails if this file sits beside any graph file or a
receipt.
