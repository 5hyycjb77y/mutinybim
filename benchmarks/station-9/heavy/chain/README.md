# Heavy tier: rebuild Station 9 from its chain steps

Station 9 was built by a chain of generated scripts, run in order, each one seeing the model the last one left. This job reruns the public steps of that chain from an empty model, then runs every step a second time on the result, and compares the outcome with `expected.json`.

```bash
npm ci    # once, Node 22
node node_modules/tsx/dist/cli.mjs benchmarks/station-9/heavy/chain/run-chain.mts /tmp/s9chain
```

It writes `chain-model.json` and `chain-steps.json` to the output folder. Exit codes: 0 matches `expected.json`, 1 differs, 3 setup error or a step refused on its first pass.

## What runs today

**2 of the chain's 30 steps** (`steps/01-station9b.ts`, `steps/02-opening-hosts-b.ts`): levels, walls, stairs, spaces and the openings hosted in the walls, 267 elements in all. The other 28 steps are being ported; some will stay out of the public form.

| Check | Proves | Expected | Label |
|---|---|---|---|
| elements | The steps build what they built for candidate 44 | 267 | ran (Mac, 3 Dec 2026, `43d4e911`) |
| kinds | Same mix: 4 stairs, 4 levels, 64 openings, 37 spaces, 158 walls | as listed | ran |
| second pass | Each step is idempotent on its own output | 0 edits, 0 refused | ran |
| in public export | Every element built exists, with the same kind, in `../../model/` | 0 missing (1 space replaced by a later step, allowed) | ran |
| model sha256 | The rebuild is deterministic, byte for byte | `9303cb2f…` | ran |

The ported steps differ from the generated originals only in their header line and one comment (an internal file reference). Their output is byte-identical to the originals'.

## Why it matters

The fast tier checks the finished model. This job checks that the model can be **rebuilt** from scripts by the engine at this commit: an engine change that alters what a step writes shows up as a changed sha, and a step that starts editing its own output shows up on the second pass.
