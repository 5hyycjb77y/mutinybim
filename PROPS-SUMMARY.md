# MutinyBIM editing guarantees · checkpoint

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · 232 completed seeds (0–231), 46,400 generated steps in 591.417 s of recorded seed time. The run ended without its final aggregate. Counts come from completed seed files. 46,168 commands, 30,731 accepted, 15,437 typed refusals and 232 branch scenarios. 223 of 236 registered command types attempted. 72 committed at least once. No command exceptions recorded.

**Ran** · 5,960 save/load, changeset and units checks each. 23,840 core handler comparisons. 64 random lint deferrals and 106 capped comparisons. An additional 19 targeted seeds covered the known shapes and one IFC room round trip. Two Showcase seeds exercised six edits, five committed and all five lint calls deferred. Live MCP, full Jest, observation writes and the million-edit target were **not run**.

**Triage** · 15 reproducible behaviour defects including known cases, one test-only lock-policy mismatch. One fix verified, 14 product cases need review. Deferred calls excluded from pass and failure totals. No confirmed environmental product failures or flakes. The two directions of a lint mismatch and both #963 symptoms are grouped by cause. The count describes cases, not distinct patches.

## Three priorities for Kenny

1. [Partial merges](findings/partial.md) can omit a deletion without a conflict.
2. [Sill selection](findings/sill.md) can acknowledge a resolution while storing the wrong design.
3. [Phase restoration](findings/restore.md) can silently reclassify deleted work when it returns.

## Replay from the checkout after npm ci

```sh
node --import tsx scripts/props/run.mts --case corpus --seeds 0..18 --budget 5m --out props-out/corpus --shrink
node --import tsx scripts/props/run.mts --seeds 0..499 --steps 200 --budget 20m --out props-out/long
```

Each command exits 1 on findings. Use a new directory when changing the checkout. The fast gate is `node_modules/.bin/jest --runInBand scripts/props/props.test.ts`. On the fix branch run `node --import tsx scripts/props/run.mts --case level --seeds 10..12 --out props-out/level`.
