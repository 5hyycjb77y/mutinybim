# Verification: bim-pack-openings (slice 1 and the OP-7 exit-door rules)

Every claim is labelled **ran** (a command ran and its output is quoted), **read** (code read at upstream main
`43d4e911`) or **design** (a choice the builder made, and it can be reversed). Timings are from the integrator Mac,
a fanless laptop, with one heavy job at a time.

## What ran

- **ran**: jest on this package (15 suites, 247 tests pass), with the private clean-room term list enabled.
  `node node_modules/jest/bin/jest.js --ci --runInBand packages/bim-pack-openings`
- **ran**: a narrow typecheck of this package's src and tests (exit 0), and the repo's `npm run -s typecheck`
  (exit 0, 22 s).
- **ran**: ESLint on the package (exit 0). See the gaps below: the repo's rules barely touch this package.
- **ran**: the licence check, `node eslint/plugins/mutinybim-oss-boundary-licenses.mjs`:
  "38 packages, all Apache-2.0; 0 chat packages, no refused dependencies".
- **ran**: the neighbouring upstream checks pass (7 suites, 30 tests): import layers, the lengths-in-display-units
  ratchet, image packages, pack isolation, the civil pack, the core tool budget, and no add-on cycle in lint.
- **ran**: `npm run -s docs:check` (exit 0).
- **ran**: footprint. Against `43d4e911`, the branch changes only `packages/bim-pack-openings/**` and the two
  workspace entries in `package-lock.json`. No file under bim-kernel, bim-lint or bim-first-party changes.
- **ran**: the miswire demo, `node node_modules/tsx/dist/cli.mjs packages/bim-pack-openings/examples/run-demo.ts`.
  It ends "11 of 11 mistakes were each caught by exactly one check." `__tests__/demo.test.ts` runs the same
  mistakes in jest.

### The gate (`__tests__/gate.test.ts`, ran)

- Seven clean doors raise no openings finding. Eleven miswired doors raise exactly one each, and together they
  cover all eleven rule ids.
- Each miswired door's fix clears it without touching any other door. With every fix applied, the facility has no
  openings findings.
- Mutation proof: one named single change per rule on a clean door raises exactly that rule on that door, and
  nothing on any other door (all eleven rules).
- Wider matrix, each clean door against each rule (77 combinations): 53 pass with one change, and 24 are logged as
  N/A. Most N/A cases need two changes:
  - the door is unrated and stands in an unrated wall, so the rated-door rules need two changes;
  - the door's set already lacks a closer or latching;
  - rating the door or its wall also trips the closing rule;
  - an exit rule on a door with no occupant load and no egress direction;
  - the width mutation gives the door a load of 150. On a door with no egress direction, that load's row needs a
    swing direction, so "not checked" fires too, or alone where the door is already wide enough.
  Every rule has at least one passing combination.

### The exit-door rules (`__tests__/exit-rules.test.ts`, ran)

These 24 tests cover the following:

- the exit table record and its row picker;
- doors with no load;
- swing with and against egress, below the swing threshold, and the door's swing side flipped (−1);
- double-acting doors, which swing both ways and pass;
- pairs;
- width under the minimum, exactly at it, and with a large load;
- width still checked when the swing can't be;
- every "not checked" reason.

One per-edit `lintEdit` test shows that editing the exit table raises the width finding.

### Lint cost per edit (`__tests__/lint-budget.test.ts`, ran)

This is the per-edit API (`lintEdit`) on one warm engine: 3 untimed warm-ups, then 21 timed real edits. The edits
cycle through:

- a door's rating;
- its hardware set's closing device (a saved record replaced);
- its host wall's rating.

The pack set holds all eleven rules, the three exit rules included. Every block's status is "ok", and 14 of the 21
timed edits raise or resolve an openings finding.

| Model | With openings (min / median / p95 / max) | Without openings, median | Pack's own median cost |
| --- | --- | --- | --- |
| Gate facility (18 doors) | 0.20 / 0.85 / 1.46 / 1.53 ms | 0.04 ms | 0.80 ms |
| XS full model (2,121 elements, 16 doors) | 0.19 / 0.90 / 1.25 / 1.29 ms | 0.05 ms | 0.85 ms |

Budgets:

- `LINT_BUDGET_MS = 50` is the per-edit hard stop (bim-lint/src/block.ts:17).
- `lint.advance.50` is the repo's per-edit target: p50 5 ms, p95 10 ms (docs/perf/mutinybim-budgets.json).

Both runs are under both budgets with room to spare. The test asserts a median under 50 ms unless `MUTINYBIM_PERF_BUDGETS=relative` (as CI sets it). Run to run, the medians move by about 0.2 ms.

### Clean room (`__tests__/clean-room.test.ts`, ran)

- The public checks pass:
  - the package is unscoped and private, with peers only on `@permitzip/bim-*` and zod;
  - src imports only the runtime entry, the kernel, rated routes, zod and its own files;
  - nothing names the upstream owner outside package names;
  - there are no home paths, no e-mail addresses, no millimetre strings in src and no lint disables;
  - only the two bare test files carry the bare-kernel marker.
- The private term list lives outside the repo, and the test reads it from the path in `OPENINGS_CLEAN_ROOM_TERMS`:
  - with the list set, there are 0 hits;
  - with a decoy list holding one generic phrase, the check fails and reports file:line plus the term's line number, never the term;
  - with the env unset, it is skipped with a warning.

## Bugs found and fixed after slice 1 (ran)

- **Wall name in rating messages** (commit `d7cbd2ea`), found by the demo. Lint names a wall "wall <type>", so the
  message read "that wall wall …" and didn't tell walls apart. Messages now name the wall by its id. The exact
  messages are pinned in `__tests__/rating-rule.test.ts`.
- **Double-acting door with no egress direction** (in the OP-7 commit, before it landed), found by the matrix. Such a door
  raised "not checked", even though it swings both ways and needs no direction. Swing kind is now read before the
  egress direction. A red test came first.
- **Stale door count in the timing test's name** (in the OP-7 commit). It said 14 doors after the gate grew to 18.
  The name now takes the count from the fixture.

## What was read

- **read**: the add-on contract, catalog record rows, rating kinds, form schedules, schedule templates, lint rules
  and per-edit lint at `43d4e911`. The file:line references are in the build notes kept beside this work.
- **read**: the Architecture add-on's door operation, handing and swing fields, which the exit rules read through
  the door's `swing_side` field.

## Design choices

- **design**: the door field is the add-on's own `openings.hardware_set`, not the library's `arch.hardware_set`
  (the README says why).
- **design**: there are eleven rules with one claim per finding. `rating_not_checked` and `exit_not_checked` (info)
  and `door_rating_unreadable` (warning) say why a check couldn't run. They are still rules, each with its own
  miswired door and mutation in the gate.
- **design**: closing, latching and hold-open apply when the door is rated or its host wall is rated. Panic hardware
  counts as latching in slice 1 (an open trade question).
- **design**: `hardware_set_missing` is unavailable until the model holds at least one hardware set.
- **design**: the rating table and the exit table are catalog records saved in the model. The add-on ships no
  numbers. Every value in the test tables is made up, so they can't be mistaken for code values.
- **design** (OP-7):
  - An exit door is a door with a supplied occupant load (`openings.occupant_load`). The add-on doesn't work out
    occupant load.
  - The egress direction (`openings.egress_direction`) uses the Architecture swing words, inward or outward. It is
    compared with the door's resolved swing side.
  - Clear width is the opening's nominal width, with no deduction for stops or hardware (README trade question 5).
  - The row used is the one with the largest minimum load at or below the door's load. Project tables beat firm
    tables, as for ratings.
  - A double-acting door passes the swing check.
  - A door that doesn't swing (a slider, for example) gets "not checked" when the row needs a swing direction.
- **design**: OP-7 needed no kernel change, so there is no kernel gap to report.

## Known gaps

- The repo's ESLint config barely covers this package: a probe through stdin shows `var` and `as any` both pass. The
  kernel's pack-isolation test checks only `bim-pack-civil` (its `PROOF_PACKS`), not this package.
- Hosts can't load out-of-tree add-ons yet, so this package runs only in tests and the demo script.
- The `missing` rating state (no fire_resistance kind) is reachable only on a bare kernel. It is tested by calling the
  rules directly with a hand-built rule context, not through the lint engine.
- The timed edits don't include an occupant-load, egress-direction or exit-table edit. The per-edit exit-table test
  is functional, not timed.
- Egress on an electrified opening (OP-6) isn't built.
