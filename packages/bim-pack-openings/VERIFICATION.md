# Verification: bim-pack-openings slice 1

Every claim is labelled **ran** (a command ran and its output is quoted), **read** (code read at upstream main
`43d4e911`) or **design** (a choice the builder made, and it can be reversed). Timings are from the integrator Mac,
a fanless laptop, with one heavy job at a time.

## What ran

- **ran**: jest on this package (13 suites, 199 tests pass), with the private clean-room term list enabled.
  `node node_modules/jest/bin/jest.js --ci --runInBand packages/bim-pack-openings`
- **ran**: a narrow typecheck of this package's src and tests (exit 0), and the repo's `npm run -s typecheck`
  (exit 0, 23 s).
- **ran**: ESLint on the package (exit 0). See the gaps below: the repo's rules barely touch this package.
- **ran**: the licence check, `node eslint/plugins/mutinybim-oss-boundary-licenses.mjs`:
  "38 packages, all Apache-2.0; 0 chat packages, no refused dependencies".
- **ran**: the neighbouring upstream checks pass (7 suites, 30 tests): import layers, the lengths-in-display-units
  ratchet, image packages, pack isolation, the civil pack, the core tool budget, and no add-on cycle in lint.
- **ran**: `npm run -s docs:check` (exit 0).
- **ran**: footprint. Against `43d4e911`, the branch changes only `packages/bim-pack-openings/**` and the two
  workspace entries in `package-lock.json`. No file under bim-kernel, bim-lint or bim-first-party changes.

### The gate (`__tests__/gate.test.ts`, ran)

- Six clean doors raise no openings finding. Eight miswired doors raise exactly one each, and together they cover
  all eight rule ids.
- Each miswired door's fix clears it without touching any other door. With every fix applied, the facility has no
  openings findings.
- Mutation proof: one named single change per rule on a clean door raises exactly that rule on that door, and
  nothing on any other door (all eight rules).
- Wider matrix, each clean door against each rule (48 combinations): 38 pass with one change. 10 are logged as N/A,
  because the door is unrated and in an unrated wall (so the rated-door rules need two changes), or its set already
  lacks a closer or latching, or rating its wall also trips the closing rule. Every rule has at least one passing
  combination.

### Lint cost per edit (`__tests__/lint-budget.test.ts`, ran)

This is the per-edit API (`lintEdit`) on one warm engine: 3 untimed warm-ups, then 21 timed real edits. The edits
cycle through a door's rating, its hardware set's closing device (a saved record replaced) and its host wall's
rating. Every block's status is "ok", and 14 of the 21 timed edits raise or resolve an openings finding.

| Model | With openings (min / median / p95 / max) | Without openings, median | Pack's own median cost |
| --- | --- | --- | --- |
| Gate facility (14 doors) | 0.15 / 0.66 / 1.16 / 1.58 ms | 0.04 ms | 0.62 ms |
| XS full model (2,121 elements, 16 doors) | 0.20 / 0.94 / 1.21 / 1.57 ms | 0.06 ms | 0.88 ms |

The budgets: `LINT_BUDGET_MS = 50` (the per-edit hard stop, bim-lint/src/block.ts:17), and the repo's per-edit target
`lint.advance.50` of p50 5 ms and p95 10 ms (docs/perf/mutinybim-budgets.json). Both runs are under both budgets
with room to spare. The test asserts median < 50 ms unless `MUTINYBIM_PERF_BUDGETS=relative` (as CI sets it).

### Clean room (`__tests__/clean-room.test.ts`, ran)

- The public checks pass: an unscoped private package, with peers only on `@permitzip/bim-*` and zod. Src imports
  only the runtime entry, the kernel, rated routes, zod and its own files. Nothing names the upstream owner outside
  package names. There are no home paths, no e-mail addresses, no millimetre strings in src and no lint disables,
  and only the two bare test files carry the bare-kernel marker.
- The private term list lives outside the repo and is read from the path in `OPENINGS_CLEAN_ROOM_TERMS`. With it set,
  there are 0 hits. With a decoy list holding one generic phrase, the check fails and reports file:line plus the
  term's line number, never the term. With the env unset, it is skipped with a warning.

## What was read

- **read**: the add-on contract, catalog record rows, rating kinds, form schedules, schedule templates, lint rules
  and per-edit lint at `43d4e911`. The file:line references are in the build notes kept beside this work.

## Design choices

- **design**: the door field is the add-on's own `openings.hardware_set`, not the library's `arch.hardware_set`
  (the README says why).
- **design**: there are eight rules with one claim per finding. `rating_not_checked` (info) and
  `door_rating_unreadable` (warning) say why a check couldn't run. They are still rules, each with its own
  miswired door and mutation in the gate.
- **design**: closing, latching and hold-open apply when the door is rated or its host wall is rated. Panic hardware
  counts as latching in slice 1 (an open trade question).
- **design**: `hardware_set_missing` is unavailable until the model holds at least one hardware set.
- **design**: the rating table is a catalog record saved in the model. The add-on ships no rating numbers, and the
  test table's values are invented.

## Known gaps

- The repo's ESLint config barely covers this package: a probe through stdin shows `var` and `as any` both pass. The
  kernel's pack-isolation test checks only `bim-pack-civil` (its `PROOF_PACKS`), not this package.
- Hosts can't load out-of-tree add-ons yet, so this package runs only in tests.
- The `missing` rating state (no fire_resistance kind) is reachable only on a bare kernel. It is tested by calling the
  rules directly with a hand-built rule context, not through the lint engine.
