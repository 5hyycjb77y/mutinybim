# Issue #433 reproduction

**Ran.** Pinned main retained **1 of 2** doors on a wall formed by two collinear segments. The same loss reproduced as **1 of 5** with five segments. Replaying `0312dfa` on the identical pin recovered **2 of 2** and **5 of 5** in both analytical boundaries and the registered `thermal.epjson` export. MutinyBIM's structural epJSON validator passed in both states, with zero validation errors and warnings. [GitHub issue #433](https://github.com/permitzip/mutinybim/issues/433)

| Ran | Authored doors | Analytical faces on the joined edge | Doors in analytical boundaries | epJSON `Door` records | Edge gross / net wall area |
| --- | ---: | ---: | ---: | ---: | ---: |
| Baseline, single-host control | 1 | 1 | 1 | 1 | 6.00 / 4.11 m² |
| Baseline, minimal join | 2 | 1 | 1 | 1 | 12.00 / 10.11 m² |
| Baseline, five hosts | 5 | 1 | 1 | 1 | 30.00 / 28.11 m² |
| Replay, single-host control | 1 | 1 | 1 | 1 | 6.00 / 4.11 m² |
| Replay, minimal join | 2 | 2 | 2 | 2 | 12.00 / 8.22 m² |
| Replay, five hosts | 5 | 5 | 5 | 5 | 30.00 / 20.55 m² |

**Ran.** On baseline the joined edge became one face associated with `wall-1`, so its only opening was `door-1`. The gross area was conserved, and the analytical net area consequently included 1.89 m² of missing door area in the two-door case and 7.56 m² in the five-door case. On replay the edge was divided at the authored joints, with each opening within bounds on its own segment. All six shells were reported watertight. The only exporter warnings concerned default site coordinates and default design days. The authored-model SHA-256 matched between baseline and replay for each case, and the single-host control produced identical epJSON bytes.

## Fixture

**Design.** The minimum case is one drawn triangular space on one level at elevation zero. Its outline in millimeters is `(0,0), (4000,0), (0,4000)`, with a 3000 mm ceiling height. The edge along `y = 0` has two touching 2000 mm wall segments, 200 mm thick, with a single generic 900 × 2100 mm door centered on each. The other two sides come from the space outline. No wall elements are required there. The larger comparison extends the same edge to 10000 mm with five identical segments and doors.

**Design.** Three corners are the minimum for a closed nondegenerate planar outline. Two wall segments and two openings are the minimum for a collinear join that can exhibit a one-of-many loss. The single-host control removes the join and still exports its one door. These cases minimize the number of authored elements. Each centered door leaves 550 mm to either end of its host.

**Read.** The geometry uses the documented `building.level`, `building.walls`, `building.door`, and `building.space` script helpers. The thermal pack registers `thermal.epjson`; the kernel's `exportTo` calls that writer, which invokes `compileModelToEpJson`. On pinned main, the analytical extractor selects one host for the full drawn outline edge and looks up openings from that host. [Building script reference](docs/reference/script-kit/building.md) · [Export dispatch](packages/bim-kernel/src/export/target-point.ts) · [Thermal compiler](packages/bim-pack-thermal/src/epjson/compiler.ts) · [Baseline extractor](packages/bim-kernel/src/spaces/analytical-boundaries.ts)

## Revisions and environment

| Ran | Full SHA |
| --- | --- |
| Baseline from `permitzip/mutinybim` main | `b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71` |
| Source from `5hyycjb77y/mutinybim` `codex/pr335-joins-v3` | `0312dfaa21f1a810aa769563b7c93c484cf39630` |
| Replay on baseline, detached Cloud worktree | `e85b0f14fa23f75fa79054b81115824c0b366d7a` |

**Ran.** The source and replay diffs had the same stable patch ID, `a94c3c4d2094a42686df168be244703e2edc8de2`. The replay changed only the analytical extractor and its existing tests. Both executions used the same `package-lock.json` blob, `40734c33cf70ea67e02d72f885f8c62e9c7bc065`, and the same script bytes. The evidence branch is based directly on baseline.

**Ran.** Dot Codex Cloud on 2026-12-03 UTC, Linux 6.18.64 x86_64, Git 2.56.1, Node v22.23.5, npm 10.9.9. `npm ci` succeeded in both worktrees with peer-dependency and deprecation warnings. Node came from the GitHub Actions Node versions release artifact and its downloaded SHA-256 matched the release asset digest, `e3c4eb906eda92d4082838d873ed628eb2ed937243570b618e0ad7d8681c4e55`. [Node v22.23.5 release](https://github.com/actions/node-versions/releases/tag/22.23.5-43134205651)

## Commands and output

**Ran.** After `npm ci` in each checkout, the commands below ran with the same file at `repro-433/run.ts` in both worktrees. The script runs the layout through `runScript`, applies its edit batch with the kernel, reads the analytical boundary, calls the registered exporter, validates its emitted bytes, and checks the expected counts. Only the two joined cases save full epJSON. The single-host control records its export digest.

```bash
# Baseline checkout at b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71
node --import tsx repro-433/run.ts baseline /tmp/repro-433-results/baseline > /tmp/repro-433-baseline.json

# Detached replay checkout at e85b0f14fa23f75fa79054b81115824c0b366d7a
node --import tsx repro-433/run.ts replay /tmp/repro-433-results/replay > /tmp/repro-433-replay.json
```

**Ran.** Each saved epJSON SHA-256 matched its recorded stdout. Door vertices in the files give opening areas of 1.89 m² for both baseline cases and 3.78 m² and 9.45 m² on replay, matching the analytical gross-minus-net areas.

- Baseline [stdout](repro-433/baseline/output.json), [two-door epJSON](repro-433/baseline/n2.epjson), and [five-door epJSON](repro-433/baseline/n5.epjson).
- Replay [stdout](repro-433/replay/output.json), [two-door epJSON](repro-433/replay/n2.epjson), and [five-door epJSON](repro-433/replay/n5.epjson).

**Design.** To reproduce in another clone, start at this evidence commit with Node 22 on `PATH`. Create two detached worktrees, replay the source commit in the second, and run the same script in each. A newly committed replay may have a different SHA because of commit metadata.

```bash
base=b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71
source=0312dfaa21f1a810aa769563b7c93c484cf39630
scratch=$(mktemp -d)

git fetch --no-tags https://github.com/5hyycjb77y/mutinybim.git refs/heads/codex/pr335-joins-v3
git cat-file -e "$source^{commit}"
git worktree add --detach "$scratch/baseline" "$base"
git worktree add --detach "$scratch/replay" "$base"
git -C "$scratch/replay" cherry-pick --no-commit "$source"
git -C "$scratch/replay" diff --cached --stat
git -C "$scratch/replay" commit -s -m 'Replay wall-face subdivision for issue 433'

for mode in baseline replay; do
  mkdir -p "$scratch/$mode/repro-433"
  cp repro-433/run.ts "$scratch/$mode/repro-433/"
  (
    cd "$scratch/$mode" || exit
    npm ci &&
      node --import tsx repro-433/run.ts "$mode" "$scratch/$mode/output" > "$scratch/$mode.json"
  ) || exit
done
```

Run `git -C "$scratch/replay" diff HEAD^ HEAD` to inspect the applied source patch.

## What was not checked

**Ran scope.** The checks ended at export and MutinyBIM's structural validator. EnergyPlus simulation, heat-load impact, editor rendering, interzone pairing, other analytical geometries, and the full repository test suite were outside the run.
