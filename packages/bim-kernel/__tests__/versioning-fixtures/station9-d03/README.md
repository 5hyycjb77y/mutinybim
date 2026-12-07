# Station 9 d03 / d01: the files and how they were made

The real case behind the renumbered-host fixtures. Station 9's heavy chain, step 09, routes the supply duct d03 as a
branch of d15-s1, then routes d01 as a branch of `d03-s2`. On 43d4e911, d03 starts with a 150 mm narrowing stub, so
`d03-s2` is the leg running north and d01 tees into it. #505 dropped the stub d03 never needed, so the same command
now makes one piece fewer, `d03-s2` is the leg after the elbow, and step 09's d01 is refused.

| File | What it is | Built by |
|---|---|---|
| `base.json` | Minimal model: the chain's 5 levels, then step 09's d15 and d03 commands (route and tag), replayed | 43d4e911 (pre-#505 engine) |
| `main.json` | The same, with the same commands | 00bc2a0e (engine unchanged at this branch's tip) |
| `branch.json` | Step 09's d01 `route_run`, as the kit emitted it on 43d4e911: `from: run_branch d03-s2` | 43d4e911 |
| `chain-43d4e911.json`, `chain-00bc2a0e.json` | Each run's commit, counts, the commands kept, the branch result on the minimal model, step 09's own refusal of d01, and the chain's records for the levels, the system, d15, d03 and d01 after step 09 | as named |
| `capture.mts` | The script that wrote all of the above | |

`../station9-d03.test.ts` checks the minimal models against the chain's own records: identical, except the system's
tags (in the chain another run tagged it first) and, on base, d01's own tap in `d03-s2`'s branch list (d01 joins after
this snapshot).

## Why the 43d4e911 engine is trusted for base

The benchmark was added after 43d4e911, but its chain was run on 43d4e911 (`benchmarks/station-9/heavy/chain/README.md`).
With the 00bc2a0e chain folder copied onto a 43d4e911 checkout, `run-chain.mts` passes all five rows: 6,417 elements,
same kinds, idempotent second pass, matches the export (6,139 identical, 278 reference form), and model sha256
`be698fcffccd51b4`, byte for byte (ran, 6 Dec 2026).

## Rebuild

From a checkout of this branch (engine 00bc2a0e), with `node_modules` installed:

```bash
NEW=$PWD; F=packages/bim-kernel/__tests__/versioning-fixtures/station9-d03
# 1. A 43d4e911 checkout, with the 00bc2a0e chain folder, the export and the capture script copied in.
git worktree add --detach ../old 43d4e911          # then give it a node_modules
git archive 00bc2a0e benchmarks/station-9/heavy benchmarks/station-9/model | tar -x -C ../old
mkdir -p ../old/$F && cp $F/capture.mts ../old/$F/
# 2. Base and the branch command, on the old engine.
cd ../old && node --no-warnings node_modules/tsx/dist/cli.mjs $F/capture.mts \
  $NEW/$F/base.json $NEW/$F/chain-43d4e911.json --write-branch $NEW/$F/branch.json
# 3. Main, and the same branch command tried on it, on this engine.
cd $NEW && node --no-warnings node_modules/tsx/dist/cli.mjs $F/capture.mts \
  $F/main.json $F/chain-00bc2a0e.json --try-branch $F/branch.json
```

Each capture runs steps 01-08 and step 09 of the chain (about 4 s) and prints the branch result: `ok` on 43d4e911,
`unsupported_geometry: The branch has to leave 17¾"x17¾" supply air duct from its side` on 00bc2a0e.
