# K4 independent mechanics review

**Design verdict — hold PR2 for correctness changes.** Two high-severity findings affect valid stored travel. A host without the mesh provider returns a finite enclosure smaller than the actual solid, and the clearance rule can miss an obstacle that the part occupies halfway through travel. Three medium findings affect direct sweep calls, closure refusal and mounted IFC fallback. **Ran** all 183 tests in the nine changed suites successfully. The isolated review suite produced eight intentional failures and six passing controls.

## Revisions and method

**Ran.** Linux x86-64, Node 22.23.5, npm 10.9.9, clean checkout and `npm ci`. The reviewed head was `573e0d36b5f049ce1ea68eee1d1981ec91497c24` on `dot/kernel-pr2-main`. Its comparison base was `715c9b7be50a7e0f78c09c71cf1b92720f6a7c87` on `dot/kernel-pr1-main`. Git ancestry and remote refs confirmed upstream main `855ebce397775d66f6c820b6ba0e45a7b7c21d86`. The incremental range contains six commits. **Read.** Original `claude/kernel-pr2` at `6072889c6365faea049f094f7598023b036d0d4c` served as comparison context. The kernel part-model directory matches the refreshed tip.

## Findings

### A · High · A certified box and an uncertain travel's finite reach both exclude a real mesh

**Ran.** Give a 100 × 40 mm profile a straight path ending 40 mm sideways and 1000 mm above its start. Attach the solid to a 10 mm horizontal slide. The type validates. With no mesh provider, the certified top is **1000 mm**. At half slide the Manifold mesh reaches **1000.7996826171875 mm**. In a second valid part the same rail stays fixed while a separate tab slides up to 1 mm and back. The analytic host marks this travel uncertain but still reports a finite reach topping out at **1000.0001220703125 mm**. The rail breaches that bound too. Registering the real mesh provider encloses the vertex in both cases. A perpendicular path passes as a control.

**Read.** The tangent passes the alignment tolerance. The solid extrudes along the profile normal by the path's full length, while the analytic end frame advances along the slanted path. PR2 uses the resulting analytic box for travel and checks for escaping vertices only on hosts with a mesh provider. The two direction choices already existed in PR1. The certified sweep and finite reach are new consumers. `packages/bim-kernel/src/part-model/resolve-2.ts:384`, `resolve-2.ts:414`, `resolve-2.ts:415`, `packages/bim-kernel/src/parts.ts:979`, `parts.ts:994`.

### D · High · Clearance misses a real mid-travel contact and drops the uncertainty from a reported hit

**Ran.** A 100 × 40 × 100 mm block slides along Y by `1600 * q * (1 - q)` with hard stops at 0 and 400 mm. A single sweep interval sees the block at home at both ends. The kernel correctly marks the sweep uncertain, returns a sampled Y maximum of 40 mm and supplies finite reach beyond Y = 420 mm. With the block parked, `clearance-intrusion` gives no finding for a narrow obstacle centred at Y = 420 mm. The same model posed at q = 0.5 produces a real `clash-hard` hit. Moving the obstacle to Y = 20 mm produces a clearance finding that gives penetration depth and omits the uncertainty.

**Read.** The placed zone retains the sampled box and discards the reach. Lint queries candidates only inside that box and formats its result from the plain zone name. This contradicts the documented use of reach for checks and the stated uncertainty reporting. `packages/bim-kernel/src/parts.ts:710`, `packages/bim-kernel/src/spatial.ts:787`, `spatial.ts:814`, `packages/bim-lint/src/rules/packs/spatial.ts:82`, `spatial.ts:97` (lint). **Design.** The reach is enough to identify a possible contact. A definite contact requires a witness such as the midpoint used here.

### C · Medium · The public sweep API gives finite guarantees for changing geometry

**Ran.** One extrusion, no joints, no stored positions. Give its height the formula `100 + 80 * q * (1 - q)`. A direct one-interval `partSweep` reports a certified 100 mm top. Independent resolution gives 120 mm halfway through. With a 1 mm nonlinear slide and height `100 + 4000 * q * (1 - q)`, the result carries the uncertainty flag but also offers finite reach of **143.8285990884351 mm**. The actual midpoint height is **1100 mm**. Both part types validate. A linearly increasing height is enclosed in the control.

**Read.** Stored travel validation rejects shape drivers. Direct calls accept them, rebuild the sampled solids, and evaluate certification against joint and closure motion. Finite fallback reach uses the first body's drawn dimensions. The existing baseline explicitly exercises direct shape-changing sweeps. `packages/bim-kernel/src/parts.ts:687`, `parts.ts:726`, `parts.ts:954`, `parts.ts:973`, `parts.ts:994`; `packages/bim-kernel/__tests__/part-positions-motion.test.ts:89`.

### B · Medium · Refining a certified rotation refuses an invariant pin gap

**Ran.** Put both check-only closure points on the same block at X = 7 and 7.01 mm. Use the default 0.01 mm tolerance. The block rotates from 0° to 90°. One interval certifies the full sweep. Two intervals refuse q = 0.5 (45°). The points undergo the identical rigid transform, so their separation is constant.

**Read.** The certification logic recognises a same-body closure as invariant. The pose check independently transforms both points, subtracts them in the posed frame and compares the rounded norm strictly to tolerance. In double precision these coordinates give 0.009999999999999787 mm at rest and 0.010000000000000358 mm at 45°. `packages/bim-kernel/src/parts.ts:800`, `packages/bim-kernel/src/part-model/resolve-3.ts:426`, `resolve-3.ts:436`, `resolve-3.ts:450`.

### E · Medium · IFC box fallback drops the mount of a posed body

**Ran.** Place a 100 × 40 × 250 mm block on its side and slide it 10 mm along Y. Reading the exported STEP representation gives local extents **X [0, 100], Y [10, 50], Z [0, 250]** with the provider absent. The correct mounted extents are **X [−250, 0], Y [10, 50], Z [0, 100]**. The provider-backed export passes. A half-folded three-body control also passes for every mounted vertex (to the writer's 0.01 mm precision), every one-based triangle index, the closed flags and item order in the representation.

**Read.** The mesh branch applies the mount. The fallback resolves the joint pose, takes its unmounted box and writes that box in the product frame. The fallback line is inherited from PR1 and still affects the new schema-3 case. `packages/bim-ifc/src/export.ts:1104`, `export.ts:1107`; `packages/bim-kernel/src/part-mount.ts:30`.

## Reproduction

**Ran.** On the report checkout under Node 22, the following commands select the baseline and the opt-in evidence. Default Jest discovery excludes the proof file. Each failing case has “intentional failure” in its name. The first working install used a writable temporary npm cache.

```bash
npm_config_cache=/tmp/k4-npm npm ci --no-audit --no-fund
git diff --name-only 715c9b7be50a7e0f78c09c71cf1b92720f6a7c87 \
  573e0d36b5f049ce1ea68eee1d1981ec91497c24 -- '*.test.ts' |
  xargs npm test -- --runInBand --runTestsByPath
npm test -- --runInBand --testMatch '**/*.proof.ts' \
  --runTestsByPath review-pr2/mechanics.proof.ts
```

**Ran.** The baseline covered mechanisms, closure solves, positions and motion, solved-turn sweeps, part models, matrix helpers, IFC meshes, mechanism clash and older-peer protocol. The corrected nine-suite run passed 183/183. An earlier invocation named the clash suite under the script package and Jest reported a missing file. The correct path is in the lint package. The evidence suite ran 14 cases. A and C each have two intentional failures, B and E one each, D two.

**Ran.** Public upstream #439 had zero discussion comments, inline comments and submitted reviews on the initial check and the pre-publication recheck.

## What was not checked

**Scope.** This review covers synthetic fixtures on the exact refreshed head. It omits the full monorepo suite, typecheck, browser and desktop behaviour, performance, external IFC viewers and exhaustive mechanism or numerical coverage. IFC assertions cover local product geometry. No Mac, private project or tender inputs were used.
