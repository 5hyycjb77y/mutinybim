# Verification: bim-pack-openings (slice 1, the OP-7 exit-door rules, the review fixes, OP-6 and batches 7 to 9)

Every claim is labelled **ran** (a command ran and its output is quoted), **read** (code read at upstream main
`43d4e911`) or **design** (a choice the builder made, and it can be reversed). Timings are from the integrator Mac,
a fanless laptop, with one heavy job at a time.

## What ran

- **ran**: jest on this package (29 suites, 369 tests pass and 1 is skipped), with the private clean-room term list
  enabled. The skipped test, and the three held as expected failures, are listed under "The review" below.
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
- **ran**: the miswire demo, `node node_modules/tsx/dist/cli.mjs packages/bim-pack-openings/examples/run-demo.ts`.
  It ends "13 of 13 mistakes were each caught by exactly one check." `__tests__/demo.test.ts` runs the same
  mistakes in jest.

### The review (ran)

A hostile review of slice 1 (`REVIEW-OPENINGS.md` beside this file, reviewing `ec7950a4`) raised 19 findings and
15 red tests (`__tests__/astra-*.test.ts`, kept here as regression tests). All 15 were still red on `1f47853e`.

- 11 of them are now plain passing tests, each turned green by its fix.
- Three stay red on purpose, as jest `it.failing` tests: they pass while the bug is there and fail once it is fixed.
  Each is a gap outside this package:
  - the editor's schedule cell planner opens a schedule without the add-on's fields;
  - the lint engine's pre-edit pass doesn't re-run rules for a record the edit creates (two tests).
  The add-on's side of the schedule edit is shown working by a control test in `__tests__/hardware-sets.test.ts`.
- One is skipped with an objection to what it asks for: lint passing a set id with spaces at its ends. Lint now
  agrees with the door schedule instead, which shows the stored value as is.

The findings without a red test were each either fixed with a new test or answered with an objection. The fix
commits and objections are in the review notes kept beside this work.

### The gate (`__tests__/gate.test.ts`, ran)

- Nine clean doors raise no openings finding. Thirteen miswired doors raise exactly one each, and together they
  cover all thirteen rule ids.
- Each miswired door's fix clears it without touching any other door. With every fix applied, the facility has no
  openings findings.
- Mutation proof: one named single change per rule on a clean door raises exactly that rule on that door, and
  nothing on any other door (all thirteen rules).
- Wider matrix, each clean door against each rule (117 combinations), trying every listed single change per cell:
  81 pass with one change, and 36 are logged N/A. The N/A cells are pinned, so a cell that passed can't quietly turn
  into an N/A. Each needs two changes:
  - the door is unrated and stands in an unrated wall, so the rated-door rules need two changes;
  - the door's set already lacks a closer or latching;
  - rating the wall also trips the closing rule;
  - the swing rule on a door with no occupant load and no egress direction;
  - the width mutation gives the door a load of 150. On a door with no egress direction, that load's row needs a
    swing direction, so "not checked" fires too, or alone where the door is already wide enough;
  - D-C6 swings both ways, so a load alone raises nothing;
  - either egress rule on a door with no occupant load needs a load and a lock.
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

### OP-6: egress on an electrified opening (ran)

`__tests__/electrified-lock.test.ts` (11 tests) covers the two hardware-set fields:
- the choices;
- a set saved without them still reads, as not electrified;
- all four lock and egress-side pairs save;
- an electrified lock with no egress side is refused, and so is an egress side with no electrified lock, each
  naming the field;
- the hardware-set form shows both fields.

`__tests__/egress-rule.test.ts` (18 tests) covers:
- the lock's four states, and which of them block egress for each pair of fields;
- the exact message for a fail-secure lock and a fail-safe lock that hold the egress side;
- the passing cases;
- a long door mark and set id, which still leave the blocking states in the message;
- a door with no occupant load (not checked);
- a load that doesn't read (still checked for its lock);
- a door with no readable set (left to `hardware_set_missing`);
- per edit, through `lintEdit`: holding the egress side raises the finding, and freeing it resolves it.

The gate has two more doors: D-C8, a clean exit door whose fail-safe lock leaves egress free, and D-F12, whose
fail-secure lock holds it. The demo has a twelfth mistake.

### Batch 7: egress-side locks that aren't electrified (`__tests__/mechanical-lock.test.ts`, ran)

These 20 tests cover the following:
- the `mechanicalLock` choices, each one saving, and a set saved without the field;
- the field sitting beside an electrified lock without changing it;
- no fail state: `fail_safe` and `fail_secure` are refused here;
- the form column;
- `egress_lock_operation`:
  - the exact message for a lock that needs a key, a tool or special knowledge, and for one that takes more than one
    operation;
  - the passing cases;
  - a door with no load, and one with no readable set;
  - both egress rules on one door, one claim each;
  - the electrified four-state check left as it was;
  - a long mark and set id;
  - per edit, a key-needed lock raising the finding.
- The rule tests use `toStrictEqual`, because `toEqual` ignores an undefined array item. That would let a test naming
  an id that doesn't exist yet pass while red.

The gate has two more doors: D-C9, whose lock opens in one operation, and D-F13, whose lock needs a key, a tool or
special knowledge. The demo has a thirteenth mistake.

### Batch 8: clear-width deductions (`__tests__/exit-deduction.test.ts`, ran)

These 14 tests cover the following:
- the optional `clear_width_deduction_mm` column, read per row in millimetres or converted from cm, with no
  deduction when the column is absent;
- a door exactly at the minimum after the deduction passes, and 1 mm narrower fails;
- nominal width when the column is absent;
- the message naming the clear width, the nominal width and the deduction, outcome first, and unchanged when there's
  no deduction;
- a deduction at least as wide as the door, which leaves no clear width;
- rows that differ only in their deduction, which disagree;
- the long-name cap;
- refusals at save for a unit that isn't a length, a cell that isn't a number and a negative cell, each naming the
  column;
- a stored table with a negative deduction, which stops the check;
- per edit, adding the column raising the width finding.

The fixture's 37 mm is made up. No new rule id, so the gate, the matrix and the demo are unchanged: 81 of 117 cells
pass, and the demo catches 13 of 13 mistakes.

### Batch 9: closers per leaf on pairs (`__tests__/closing-leaves.test.ts`, ran)

These 10 tests cover the following:
- the optional `closingLeaves` field (`each_leaf` or `active_leaf_only`), an unknown value refused, and the form
  column after CLOSING;
- `rated_door_closing_latching` flagging a rated pair, or a pair in a rated wall, whose set closes only its active
  leaf, with the exact messages;
- `each_leaf` and an absent value passing;
- the field ignored on a single leaf and on an unrated pair in an unrated wall;
- per edit, the change raising the finding.

No new rule id. The gate matrix tries closing only the active leaf first on pair doors with a closer. The cells are
unchanged: 81 of 117 pass, and the demo catches 13 of 13 mistakes.

### Lint cost per edit (`__tests__/lint-budget.test.ts`, ran)

This is the per-edit API (`lintEdit`) on one warm engine: 3 untimed warm-ups, then 21 timed real edits. The edits
cycle through:

- a door's rating;
- its hardware set's closing device (a saved record replaced);
- its host wall's rating.

The pack set holds all thirteen rules, the exit and egress rules included. Every block's status is "ok", and 14 of the 21
timed edits raise or resolve an openings finding.

| Model | With openings (min / median / p95 / max) | Without openings, median | Pack's own median cost |
| --- | --- | --- | --- |
| Gate facility (22 doors) | 0.26 / 1.05 / 2.27 / 3.10 ms | 0.04 ms | 1.01 ms |
| XS full model (2,121 elements, 16 doors) | 0.22 / 1.01 / 1.44 / 1.72 ms | 0.06 ms | 0.95 ms |

Budgets:

- `LINT_BUDGET_MS = 50` is the per-edit hard stop (bim-lint/src/block.ts:17).
- `lint.advance.50` is the repo's per-edit target: p50 5 ms, p95 10 ms (docs/perf/mutinybim-budgets.json).

Both runs are under both budgets with room to spare. The test asserts them:
- on a developer machine, the median and p95 must meet the repo target, and no edit may reach the hard stop;
- with `MUTINYBIM_PERF_BUDGETS=relative` (as CI sets it), the pack's own p95 cost over the same edits without it must
  stay under the hard stop.
The log names the machine (platform, CPU and Node). Run to run, the medians move by about 0.2 ms.

### Clean room (`__tests__/clean-room.test.ts`, ran)

- The public checks pass:
  - the package is named `bim-pack-openings`, private, with exactly the kernel, pack and zod peers;
  - src imports only the runtime entry, the kernel, rated routes, the kernel's lifecycle entry (for the current
    stage only), zod and its own files;
  - nothing names the upstream owner outside package names;
  - there are no home paths, no e-mail addresses, no millimetre strings in src and no lint disables;
  - only the two bare test files carry the bare-kernel marker.
- The private term list lives outside the repo, and the test reads it from the path in `OPENINGS_CLEAN_ROOM_TERMS`:
  - with the list set, there are 0 hits;
  - with a decoy list holding one generic phrase, the check fails and reports file:line plus the term's line number, never the term;
  - with the env unset, it is skipped with a warning; with it set to a path that doesn't exist, the run fails.
  - The matcher catches a term however it is written: separators (slashes too), run together ("DF8" for "D-F8"), or
    inside a longer token. A one-token term written with other characters, such as a path fragment, matches only
    literally.

## Bugs found and fixed after slice 1 (ran)

The review's fixes are listed under "The review" above. These three are the builder's own:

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

- **design** (review fixes):
  - A saved table applies at the current stage when it names no stages or names that stage (the kernel's
    `lookupTable` rule). The project's tables beat the firm's.
  - A project table that can't be read stops the check. Two tables applying at once stop it too.
  - Table cells are converted from their column's unit; an unknown unit is refused at save.
  - A negative rating doesn't read; only zero is unrated.
  - A hardware-set id is matched exactly as stored, spaces included. Batch 10: letter case too (it was folded until
    then, against this claim); see the batch 10 section.
  - Every `DOUBLE_DOOR_*` operation is a pair. A pair whose leaves swing opposite ways gets "not checked" on an exit
    door that must swing with egress.

- **design**: the door field is the add-on's own `openings.hardware_set`, not the library's `arch.hardware_set`
  (the README says why).
- **design**: there are thirteen rules with one claim per finding. `rating_not_checked` and `exit_not_checked` (info)
  and `door_rating_unreadable` (warning) say why a check couldn't run. They are still rules, each with its own
  miswired door and mutation in the gate.
- **design**: closing, latching and hold-open apply when the door is rated or its host wall is rated. On a pair, a set
  that closes only its active leaf fails closing too (batch 9); a set that doesn't say passes (a reversible default). Panic hardware
  counts as latching in slice 1 (an open trade question).
- **design**: `hardware_set_missing` is unavailable until the model holds at least one hardware set.
- **design**: the rating table and the exit table are catalog records saved in the model. The add-on ships no
  numbers. Every value in the test tables is made up, so they can't be mistaken for code values.
- **design** (OP-7):
  - An exit door is a door with a supplied occupant load (`openings.occupant_load`). The add-on doesn't work out
    occupant load.
  - The egress direction (`openings.egress_direction`) uses the Architecture swing words, inward or outward. It is
    compared with the door's resolved swing side.
  - Clear width is the opening's nominal width, less the exit table row's optional deduction (batch 8; README trade
    question 5). The deduction is per row; a stored negative one stops the check rather than widening the door.
  - The row used is the one with the largest minimum load at or below the door's load. Project tables beat firm
    tables, as for ratings.
  - A double-acting door passes the swing check.
  - A door that doesn't swing (a slider, for example) gets "not checked" when the row needs a swing direction.
- **design**: OP-7 needed no kernel change, so there is no kernel gap to report.
- **design** (OP-6):
  - The electrified lock lives on the hardware set, as hold-open does. `electrifiedLock` holds the flag and the
    fail state together, so a fail state can't be saved without the flag. `egressSide` is what the lock does on the
    side people leave from.
  - Both fields are optional, so sets saved before OP-6 still read. An incomplete pair is refused when the set is
    saved, so the rule never guesses.
  - The rule tries all four states of one lock. A lock that holds the egress side blocks egress while powered and
    secured; a fail-secure one also blocks it whenever it's unpowered.
  - An exit door is a door with a supplied occupant load, as for OP-7.
  - No release path is modelled, so a fail-safe lock that holds the egress side is flagged even where a release
    would free it.
  - Nothing names a reader or any other device.
  - The fail-safe strictness is kept on purpose until release paths are modelled (a reversible default).
- **design** (batch 7):
  - A lock that isn't electrified is the set's optional `mechanicalLock`, described by how its egress side opens
    once locked. Absent means none.
  - It has no fail state: only `electrifiedLock` can record one. Power doesn't change it, so it blocks in every
    locked state.
  - It's a sibling rule, not part of `egress_blocked`, because it makes a different claim. A door can raise both.

## Known gaps

- The repo's ESLint config barely covers this package: a probe through stdin shows `var` and `as any` both pass. The
  kernel's pack-isolation test checks only `bim-pack-civil` (its `PROOF_PACKS`), not this package.
- Hosts can't load out-of-tree add-ons yet, so this package runs only in tests and the demo script.
- The `missing` rating state (no fire_resistance kind) is reachable only on a bare kernel. It is tested by calling the
  rules directly with a hand-built rule context, not through the lint engine.
- The timed edits don't include an occupant-load, egress-direction or exit-table edit. The per-edit exit-table test
  is functional, not timed.
- OP-6 models one lock with no release paths and no other hardware roles. The richer model needs a role list that
  hasn't been written yet. With only four states there's no state explorer and no shortest event sequence.
  TLC parity can't run on the integrator Mac, which has no Java runtime.
- A set may record panic or fire exit hardware next to a lock that needs a key. That isn't refused as
  contradictory.
- The timed edits don't include a lock edit either. The per-edit egress tests are functional, not timed.
- Two gaps outside this package, each held red by an `it.failing` test:
  - the editor's schedule cell planner opens a schedule over the built-in fields, outside the model's add-ons
    (bim-editor schedules/schedule-planner.ts);
  - the lint engine's pre-edit pass can't tell the kind of a record the edit creates (bim-lint engine.ts and
    block.ts), so the per-edit new and resolved lists are wrong when a catalog record is created.
- Lint's `reads` type lists element kinds only. The rules read the stage plan record by its kind through one
  narrow cast (`src/rules/reads.ts`); the per-edit stage test shows the engine honours it.
- `hardware_set_missing.available` walks the model once per revision through the kernel's catalog index. That
  cost is inside the measured per-edit time.
