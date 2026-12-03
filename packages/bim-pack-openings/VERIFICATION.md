# Verification: bim-pack-openings (slice 1, the OP-7 exit-door rules, the review fixes, OP-6 and batches 7 to 11)

Every claim is labelled **ran** (a command ran and its output is quoted), **read** (code read at upstream main
`43d4e911`) or **design** (a choice the builder made, and it can be reversed). Timings are from the integrator Mac,
a fanless laptop, with one heavy job at a time.

## What ran

- **ran**: jest on this package (35 suites, 477 tests pass and 1 is skipped), with the private clean-room term list
  enabled. The skipped test, and the four held as expected failures, are listed under "The review" and "Batch 10"
  below.
  `node node_modules/jest/bin/jest.js --ci --runInBand packages/bim-pack-openings`
- **ran**: a narrow typecheck of this package's src and tests (exit 0), and the repo's `npm run -s typecheck`
  (exit 0, 30 s).
- **ran**: ESLint on the package (exit 0). See the gaps below: the repo's rules barely touch this package.
- **ran**: the licence check, `node eslint/plugins/mutinybim-oss-boundary-licenses.mjs`:
  "38 packages, all Apache-2.0; 0 chat packages, no refused dependencies".
- **ran**: the neighbouring upstream checks pass (7 suites, 30 tests): import layers, the lengths-in-display-units
  ratchet, image packages, pack isolation, the civil pack, the core tool budget, and no add-on cycle in lint.
- **ran**: `npm run -s docs:check` (exit 0).
- **ran**: footprint. Against `43d4e911`, the branch changes only `packages/bim-pack-openings/**` and the two
  workspace entries in `package-lock.json` (batch 11 changes only the package entry's version, to 0.2.0). No file
  under bim-kernel, bim-lint or bim-first-party changes.
- **ran**: the miswire demo, `node node_modules/tsx/dist/cli.mjs packages/bim-pack-openings/examples/run-demo.ts`.
  It ends "14 of 14 mistakes were each caught by exactly one check." `__tests__/demo.test.ts` runs the same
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

- Ten clean doors raise no openings finding. Fourteen miswired doors raise exactly one each, and together they
  cover all fourteen rule ids. Batch 10: a door missing from the model counts as a failure, never as a clean door,
  and with every fix applied every door is still there (D-F10, replaced to widen it, is 1000 mm with its set).
- Each miswired door's fix clears it without touching any other door. With every fix applied, the facility has no
  openings findings.
- Mutation proof: one named single change per rule on a clean door raises exactly that rule on that door, and
  nothing on any other door (all fourteen rules).
- Wider matrix, each clean door against each rule (140 combinations), trying every listed single change per cell:
  97 pass with one change, and 43 are logged N/A. The N/A cells are pinned, so a cell that passed can't quietly turn
  into an N/A. Each needs two changes:
  - the door is unrated and stands in an unrated wall, so the rated-door rules need two changes;
  - the door's set already lacks a closer or latching;
  - rating the wall also trips the closing rule;
  - the swing rule on a door with no occupant load and no egress direction;
  - the width mutation gives the door a load of 150. On a door with no egress direction, that load's row needs a
    swing direction, so "not checked" fires too, or alone where the door is already wide enough;
  - any egress rule on a door with no occupant load needs a load and a lock.
  Batch 10: D-C6's "not checked" cell now passes with a load of 0, which doesn't read (the review showed one change
  was enough).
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

### Batch 10: the batch 4 to 6 verify pass (`__tests__/review-b4-6-fixes.test.ts`, `__tests__/egress-fail-safe.test.ts`, ran)

A second hostile review (`REVIEW-OPENINGS-B4-6.md` beside this file, reviewing `745ee98a`) raised one high, nine
mediums and seven lows, with 7 red tests (`__tests__/astra-followup*.test.ts`). The reviewer's patch put the report at
the repository root; it was applied with its authorship kept, with the report moved beside this file so the branch
still touches only this package. It applied without conflicts. One test needed adapting to batch 7: the hardware-set
form gained a MECHANICAL LOCK column at the end, so the review's lock-pair test reads the two cells before it
(`slice(-3, -1)` for `slice(-2)`), marked in the test. All 7 are now plain passing tests.

| Finding | Answer | Evidence |
| --- | --- | --- |
| High: a text occupant count silently picks a lower exit row | **Fixed.** A lookup column (`min_occupants`, `wall_rating_hr`) must hold numbers of 0 or more, refused at save. The table pick re-reads stored records with the same schema, so a table written by hand stops the check. | review test; 6 builder tests |
| Medium: the unit "constructor" passes save | **Fixed.** A unit is looked up as the add-on's own entry only. Only all-lowercase names could slip through, since units are lowercased: "constructor" and "\_\_proto\_\_". | review test; 16 builder tests |
| Medium: tables saved only for other stages reported as absent | **Fixed.** "No rating table applies at stage X (N saved for other stages)." No saved table at all still says none is saved. | review test; 2 builder tests |
| Medium: a rename attaches a door lint called unresolved | **Fixed** with the low below: only doors naming the set's exact id follow a rename or block a delete. | review test; 4 builder tests |
| Low: case variants resolve against the exact-id claim | **Fixed the lookup, not the contract.** The door's text must equal the saved id, letter case and spaces included, as the door schedule shows it; the finding gives the saved spelling. Consequence, tested: a rename that only changes letter case doesn't reach the doors (the kernel calls it the same name), so they are flagged. | review test; 2 builder tests |
| Medium: the form shows an invalid lock pair as ordinary values | **Fixed.** The form checks each record with the hardware-set schema: a faulted field reads "invalid (…)", a needed missing one "missing", a null "unreadable (null)". | review test; 5 builder tests |
| Medium: a long stored mark clips the egress outcome | **Fixed for every rule.** A door's mark is cut to the 40 characters a command allows. | review test; 2 builder tests |
| Low: wording beyond the modelled claim | **Fixed.** Both electrified-lock messages say "in the modelled states"; the fail-safe one adds "(no release paths)". | exact-message tests |
| Medium: first stage-plan creation omits resolved findings | **Accepted as a host gap**, held red by a new `it.failing` test. It is the catalog-create gap again: the pre-edit pass can't see the record the edit creates. | `table-stages.test.ts` |
| Low: a numeric decoy matches inside another number | **Fixed.** A one-number term is tested before the literal test. The matcher moved to `__tests__/helpers/term-match.ts` so public decoys can test it. | 2 builder tests |
| Low: the next row applies a hair before its count | **Fixed.** Rows are compared exactly: counts are typed numbers, not arithmetic. | 2 builder tests |
| Low: a blank stage id hides a damaged project record | **Fixed:** a blank stage id reads as unknown, so the damaged record applies everywhere and stops the check. **Accepted:** a current stage that can't be read makes every table apply. Only a stage plan written by hand can get there, and two applying tables still stop the check; one table naming another stage would then be used. To fix when stage plans get a fault state. | 2 builder tests |
| Low: an unknown operation is called "not a swinging door" | **Fixed.** Sliding, folding, lifting, revolving and rolling operations keep that reason; USERDEFINED, NOTDEFINED and unknown values get "doesn't say how the door moves". | 8 builder tests |
| Low: swing depends on English display text | **Accepted, fails safe.** Reading the provider's structured side would copy the Architecture add-on's logic into this one. If its words change, the side reads as unknown and the door gets "not checked", never a pass. A stable provider value is a host ask, not made here. | read |
| Medium: pair width compares the whole nominal opening | **Disagree with changing it here.** Which leaf counts (the active leaf, or both when both open in one motion) is a trade call. It goes on the questions for the trade; the deduction column (batch 8) covers a fixed allowance meanwhile. | read |
| Medium: an N/A gate cell takes one field edit | **Fixed.** The matrix tries a load of 0 for `exit_not_checked`; D-C6's cell passes. | gate matrix |
| Medium: dropping D-F10 can satisfy the repair check | **Fixed.** A door missing from the model counts as a failure, and D-F10's replacement is checked for its width and set. | 2 gate tests |
| (Run notes) the 10 ms p95 failing under parallel jest | **Accepted.** That's the environment; `MUTINYBIM_PERF_BUDGETS=relative` is the CI mode. One full serial run here hit a max outlier under load (load average 2.6); the file alone passed with a max of 3.1 ms. | `lint-budget.test.ts` |

**The trade's ruling on the fail-safe case (ran).** A fail-safe electrified lock that holds the egress side is now
`openings.egress_held_fail_safe` (warning, rule version 1): "D-101: can't be exited in one motion while powered and
secured, in the modelled states (no release paths); set HW-101's fail-safe lock holds the egress side."
`openings.egress_blocked` stays an error for fail-secure, at rule version 2 since its claim narrowed, so a decision
taken against version 1 re-opens. A separate rule rather than one rule with two severities, because a finding's id
is its rule and its doors: an accepted warning must never hide the error when the set changes to fail-secure.
Tests cover the following:
- the two rules exclusive on every lock and side pair;
- per edit, fail-safe to fail-secure resolving the warning id and raising the error id, under a different finding
  id, and back again;
- both messages whole at demo-length marks and ids.

The gate gains D-C10 (fail-secure, egress free; clean) and D-F14 (fail-safe, held; the warning's miswired door). The
named mutations are now single fields: holding D-C10's egress side raises the error, and holding D-C8's raises the
warning. The demo has a fourteenth mistake.

### Batch 11: the batch 7 to 9 verify pass (`__tests__/review-b7-9-fixes.test.ts`, ran)

A third hostile review (`REVIEW-OPENINGS-B7-9.md` beside this file, reviewing `2db59ed4`) raised five mediums and
six lows, with 5 red tests in `__tests__/astra-batches-7-9.test.ts`. It was applied the same way as the batch 10
one: authorship kept, report moved beside this file. On the batch 10 tip `27b3b136`, three of the five were already
green: batch 10's form check and exact row comparison fixed them. Batch 11 pins those three with its own tests and
fixes the other two. All 5 are now plain passing tests.

| Finding | Answer | Evidence |
| --- | --- | --- |
| Medium (batch 9): an invalid stored leaf setting prints as verified | **Fixed in batch 10, sharpened here.** The form checks each record with the hardware-set schema (batch 10, the batch 5 review's form finding). This is the same helper, not a second fix. Batch 11 quotes the stored value, so a stray space shows: `invalid ("each_leaf ")`. A null reads "unreadable (null)", and an absent field reads as unspecified ("" for CLOSING LEAVES, "none" for MECHANICAL LOCK). One helper serves every choice column; a test covers LATCHING too. | review test; 3 builder tests |
| Medium (batch 7): an unreadable operation setting prints as a choice | **Fixed in batch 10**, by the same helper; pinned with the leaf case. | review test; builder test |
| Medium (batch 8): a row permutation changes the result | **Fixed in batch 10.** Counts are compared exactly, and exact equality is transitive, so grouping doesn't depend on order. Near-duplicate counts therefore don't need refusing at save. All six orders of the review's three rows pick the 35.0000016 row (deduction 0) and give the same findings. | review test; 2 builder tests |
| Medium (batch 8): "888 mm clear, under the 888 mm" | **Fixed.** The widths the door has round down, the width it needs rounds up, and the finding says how far short: "D: 887 mm clear (924 mm wide, less 37 mm), 0.1 mm short of the 888 mm that 60 occupants need (Test-only exit table)." A shortfall under the display step (1 mm or 1/16") is given to 0.1 mm or 0.001", and reads "just short of" when even that shows 0. A shortfall of a step or more rounds up, so widening by what it says is enough. What the rule decides is unchanged, so it stays at rule version 1. | review test; 6 builder tests (mm, feet and inches, just short, no deduction, exact minimum, 40-character mark) |
| Low (batch 9): long legal ids crowd out the observed leaf | **Fixed in all three closing messages**, not just the pair one. Each now gives what the set does first, then the set id, then the requirement: "D-1: only the pair's active leaf closes (hardware set HW-1); a rated door needs a closer on each leaf." The same applies to no closer or latching, and to a mechanical hold-open. With a 40-character mark and set id, only the general requirement can be cut. | review test; 3 builder tests |
| Objection (batch 8): two wrong deduction builds survive the tests | **Fixed.** With unequal deductions (0, 37 and 40 mm), each of seven counts reads its own row. At 60 occupants, 925 passes and 924 fails. The clamped zero is pinned as displayed, in mm and in feet and inches. Mutation, ran on scratch edits that were then restored: always taking the first row's deduction fails 2 tests, and dropping the clamp fails 1. | 3 builder tests |
| Objection (batch 8): conversion can overflow | **Fixed.** A width or deduction cell that is a finite number but overflows in millimetres is refused at save: "column k, row n: too large to convert to millimetres". A table written by hand stops the check with that reason, and nothing prints as Infinity. 1e300 m still saves. Without the guard, these 3 tests fail. Rating columns convert to hours by factors of 1 or less, so they can't overflow. | 4 builder tests |
| Objection (batch 7): the legacy-record test passes for an absent record | **Fixed.** The test checks the record's id before the missing field. | `mechanical-lock.test.ts` |
| Objection (batch 8): a version-only pin can't tell builds apart | **Fixed.** The add-on is now 0.2.0, under a versioning rule (README, "Versions"). A test checks that the manifest, `package.json` and the lockfile's entry agree. Every build up to `27b3b136` called itself 0.1.0, so pin those by commit. | `pack.test.ts` |
| Objection (batch 9): the gate can substitute another closing defect | **Accepted as evidence, no change.** The gate checks rule ids per door, not reasons. The dedicated closing-leaves tests are the evidence for the active-leaf branch: the review saw 3 of 10 fail with it disabled. | read |
| Objection (batch 8): deductions of 0.3 and 0.1 + 0.2 disagree | **Kept.** Rows for one count must agree exactly, or both checks stop ("rows from 35 occupants disagree"). That never picks one row silently. A tolerance would bring back the order dependence fixed above. | design |
| Run note (batch 9): a new reason on an already-open id gives empty new and resolved lists | **Host behaviour.** The edit API compares finding ids (bim-lint `block.ts`), so a consumer that shows a finding's message needs a full refresh when only the reason changes. Listed under known gaps; not an engine ask. | read |

### Lint cost per edit (`__tests__/lint-budget.test.ts`, ran)

This is the per-edit API (`lintEdit`) on one warm engine: 3 untimed warm-ups, then 21 timed real edits. The edits
cycle through:

- a door's rating;
- its hardware set's closing device (a saved record replaced);
- its host wall's rating.

The pack set holds all fourteen rules, the exit and egress rules included. Every block's status is "ok", and 14 of the 21
timed edits raise or resolve an openings finding.

| Model | With openings (min / median / p95 / max) | Without openings, median | Pack's own median cost |
| --- | --- | --- | --- |
| Gate facility (24 doors) | 0.26 / 1.19 / 2.74 / 3.76 ms | 0.04 ms | 1.15 ms |
| XS full model (2,121 elements, 16 doors) | 0.22 / 1.02 / 1.50 / 2.01 ms | 0.06 ms | 0.96 ms |

Budgets:

- `LINT_BUDGET_MS = 50` is the per-edit hard stop (bim-lint/src/block.ts:17).
- `lint.advance.50` is the repo's per-edit target: p50 5 ms, p95 10 ms (docs/perf/mutinybim-budgets.json).

Both runs are under both budgets with room to spare. The test asserts them:
- on a developer machine, the median and p95 must meet the repo target, and no edit may reach the hard stop;
- with `MUTINYBIM_PERF_BUDGETS=relative` (as CI sets it), the pack's own p95 cost over the same edits without it must
  stay under the hard stop.
The log names the machine (platform, CPU and Node). Run to run, the medians move by about 0.2 ms. Batch 11: the
numbers above are from the file run alone. A run straight after the full suite, with other work on the Mac (load
average near 4), gave a 1.71 ms median and a 4.72 ms p95 on the gate facility, still under both budgets.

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
- **design**: there are fourteen rules with one claim per finding. `rating_not_checked` and `exit_not_checked` (info)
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
    would free it. Batch 10 (the trade's ruling): that case is a warning of its own, `egress_held_fail_safe`, until
    releases are modelled; `egress_blocked` stays an error and now covers only fail-secure.
  - Nothing names a reader or any other device.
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
- Gaps outside this package, each held red by an `it.failing` test:
  - the editor's schedule cell planner opens a schedule over the built-in fields, outside the model's add-ons
    (bim-editor schedules/schedule-planner.ts);
  - the lint engine's pre-edit pass can't tell the kind of a record the edit creates (bim-lint engine.ts and
    block.ts), so the per-edit new and resolved lists are wrong when a catalog record is created. Batch 10: the
    first stage plan is such a record, so creating it raises the new findings and resolves none of the old ones
    (`__tests__/table-stages.test.ts`).
- Batch 10 residuals from the review, answered in the batch 10 section: a current stage that can't be read makes
  every table apply; the swing side is read from the Architecture provider's display words; a pair's width is its
  whole nominal opening.
- Batch 11: when an open finding keeps its id but its reason changes (for example a set changed from "no closer" to
  "no closer and no latching"), the per-edit lists show nothing new or resolved, since the edit API compares ids
  (bim-lint block.ts). A screen that shows the message needs a full refresh. Deduction cells must agree exactly
  between rows for one count (0.3 and 0.1 + 0.2 don't).
- Lint's `reads` type lists element kinds only. The rules read the stage plan record by its kind through one
  narrow cast (`src/rules/reads.ts`); the per-edit stage test shows the engine honours it.
- `hardware_set_missing.available` walks the model once per revision through the kernel's catalog index. That
  cost is inside the measured per-edit time.
