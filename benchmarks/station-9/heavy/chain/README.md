# Heavy tier: rebuild Station 9 from its chain steps

Station 9 was built by a chain of generated scripts, run in order, each one seeing the model the last one left. This job reruns the public steps of that chain from an empty model, then runs every step a second time on the result, and compares the outcome with `expected.json`.

```bash
npm ci    # once, Node 22
node node_modules/tsx/dist/cli.mjs benchmarks/station-9/heavy/chain/run-chain.mts /tmp/s9chain
```

It writes `chain-model.json` and `chain-steps.json` to the output folder. Exit codes: 0 matches `expected.json`, 1 differs, 3 setup error or a step refused on its first pass.

## What runs today

**8 of the chain's 30 steps** (`steps/01` to `steps/08`): levels, walls, stairs, spaces and openings; structure (piles, grade beams, slabs, framing); electrical; the mechanical stage B start; civil; sprinklers; plumbing. 1,779 elements in all. The other 22 steps are being ported; some will stay out of the public form.

| Check | Proves | Expected | Label |
|---|---|---|---|
| elements | The steps build what they built for candidate 44 | 1,779 | ran (Mac, 3 Dec 2026, `43d4e911`) |
| kinds | Same mix, kind by kind | as in `expected.json` | ran |
| second pass | Each step is idempotent on its own output | 0 edits, 0 refused | ran |
| matches export | Every element built equals the one in `../../model/`, or differs only in fields a later step writes (`expected.json` `laterWrites`, from the candidate 44 build log), or is removed by a later step | 966 identical, 812 later-step fields only, 1 removed, 0 unexplained | ran |
| model sha256 | The rebuild is deterministic, byte for byte | `f9b3522f…` | ran |

The ported steps differ from the generated originals only in their header line, internal file references and first names, the same strings the export's sanitizer replaces. Their output equals the originals' output after that sanitizer, element for element. The originals give the same model on this commit and on `1012e9c`, the engine candidate 44 was built on.

Once every public step runs, `matches export` tightens to "identical" for every element, apart from the fields of steps that stay out of the public form.

**Runner note.** Each step is loaded as ESM with its kit import pointed at the runner's own copy of `@permitzip/bim-script`. Importing a step's `.ts` file directly gives it a second (CommonJS) copy of the kit, which can't see the running script: level names then stop resolving (`Element Second floor does not exist` in step 5).

## Why it matters

The fast tier checks the finished model. This job checks that the model can be **rebuilt** from scripts by the engine at this commit: an engine change that alters what a step writes shows up as a changed sha, and a step that starts editing its own output shows up on the second pass.
