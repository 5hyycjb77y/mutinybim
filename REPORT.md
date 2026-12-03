# Issue #257 display-unit sweep

**Verdict.** The branch converts 15 of the 50 ratchet hits and leaves 35 accounted for. Six built-in lint rule packs and the lint host readout also use model display units for measured lengths. The changes are ready for code review as a wording cleanup.

**Read.** Upstream `permitzip/mutinybim` `main` was pinned to `9b080262c593e3af50f94f5bdf02250dbf7b8629`. The 50 hits across 19 files were live matches at that revision. One match is an area and several are trade labels or worked examples. The branch ratchet is 35 hits across 12 files. Its matcher and package scope are identical to the pinned revision.

**Read.** Kenny's guidance and the follow-up pack PR establish the model setting, imperial fallback, shared formatters, and exceptions for trade labels, worked arithmetic, and canonical data. [Issue #257 maintainer comment](https://github.com/permitzip/mutinybim/issues/257#issuecomment-7299421773) and [PR #283](https://github.com/permitzip/mutinybim/pull/283).

**Read.** Open PR #412 had 35 changed paths at `df943c3f71deaa4a56c1889d2c067464a801b90c`. The only overlap with the baseline is `packages/bim-script/src/reference-entries.ts`, with four deferred hits. Upstream merged #412 during this sweep, advancing `main` to `d0ce04dbc51962dc09420e692b783103229756a6`. The exclusion was retained against the same 35 paths and the branch remains based on the original pin. The final changed-path intersection is empty. [PR #412 files](https://github.com/permitzip/mutinybim/pull/412/files).

## Ratchet ledger

**Read and design.** Paths use the ratchet's package keys. Line numbers refer to pinned upstream. Each row names the expression behind a single match, including multiple matches on one line.

| File and line | Expression or use | Decision | Reason |
| --- | --- | --- | --- |
| `bim-pack-mechanical/calc/mechanical/plugins.ts:21` | Handbook absolute roughness `mm` | Keep | Handbook material-property citation. |
| `bim-pack-plumbing/calc/plumbing/drainage-checks.ts:141` | `ftText(input.sewer_invert_ft)` | Keep | Input echo in worked invert arithmetic. |
| `bim-pack-plumbing/calc/plumbing/drainage-checks.ts:141` | `ftText(limitFt)` | Keep | Result of that same worked line. |
| `bim-pack-plumbing/calc/plumbing/drainage-checks.ts:142` | `ftText(input.sewer_invert_ft)` | Keep | Entered invert, echoed when no fall is added. |
| `bim-pack-plumbing/calc/plumbing/drainage-checks.ts:167` | `ftText(f.floor_ft)` | Keep | Entered fixture-floor elevation in the calc worksheet. |
| `bim-pack-plumbing/calc/plumbing/drainage-checks.ts:167` | `ftText(drainInvertFt)` | Keep | Derived drain elevation beside the entered floor in the same worksheet row. |
| `bim-pack-plumbing/calc/plumbing/drainage-checks.ts:168` | `ftText(limitFt)` | Keep | Worksheet comparison uses the worked invert result. |
| `bim-pack-plumbing/calc/plumbing/drainage-checks.ts:168` | `ftText(input.sewer_rim_ft ?? 0)` | Keep | Worksheet echoes the entered manhole cover elevation. |
| `bim-pack-plumbing/calc/plumbing/drainage-checks.ts:170` | `ftText(input.sewer_rim_ft ?? 0)` | Keep | Calc issue echoes the entered cover and reuses its fixture worksheet context. |
| `bim-pack-plumbing/routing/pipe/products.ts:283` | PPR `od` label | Keep | Catalog trade designation. |
| `kernel/ceilings/commands.ts:254` | `ftIn(c.heightMm)` | Convert | Resulting ceiling height in create and edit summaries. |
| `kernel/commands/levels.ts:479` | `feetInches(mm)` | Convert | Level-sync summaries and existing editor level messages use the same formatter. |
| `kernel/commands/views.ts:1244` | Model crop centre displacement | Convert | Derived model coordinates use `lengthText`. |
| `kernel/commands/views.ts:1244` | Viewport destination centre | Convert | Both paper positions use `paperLengthText`. |
| `kernel/commands/views.ts:1244` | Paper height and its dimension suffix | Convert | Both sheet dimensions use `paperSizeText`. |
| `kernel/connections/integrity.ts:104` | Round connector diameter | Defer | Profile labels can denote nominal or physical sections. Changing how they are shown needs a contract decision. |
| `kernel/connections/integrity.ts:105` | Rectangular or oval connector width | Defer | Same profile-label ambiguity. |
| `kernel/connections/integrity.ts:105` | Rectangular or oval connector height | Defer | Same profile-label ambiguity. |
| `kernel/drawing/views.ts:2168` | Printed level elevation callout | Keep | Drawing annotation with its own units. |
| `kernel/elements/commands.ts:688` | Rounded height written by the command | Convert | Edit confirmation uses the same whole-mm value the height write uses. |
| `kernel/elements/commands.ts:703` | Applied thickness `t` | Convert | Edit confirmation uses `fineLengthText` to retain the existing tenths-of-a-mm precision in metric. |
| `kernel/import/plan.ts:163` | Fallback level elevation in name | Keep | Stored name and collision handling depend on the generated text. |
| `kernel/part-model/resolve-2.ts:277` | No-depth feature end | Defer | Model-independent part-definition validator. Display settings and the desired precision of the input coordinates are unspecified here. |
| `kernel/part-model/resolve-2.ts:277` | No-depth feature start | Defer | Same model-independent validator. |
| `kernel/part-model/resolve.ts:59` | No-depth feature end | Defer | Model-independent part-definition validator. Display settings and the desired precision of the input coordinates are unspecified here. |
| `kernel/part-model/resolve.ts:59` | No-depth feature start | Defer | Same model-independent validator. |
| `kernel/reference-geometry/linked-copies.ts:134` | Distance a copied source moved | Convert | Human-readable review row uses the current editor model's units. |
| `kernel/routing/rules.ts:153` | Rectangular width | Keep | Routing trade callout. |
| `kernel/routing/rules.ts:153` | Rectangular height | Keep | Routing trade callout. |
| `kernel/routing/rules.ts:155` | Oval width | Keep | Routing trade callout. |
| `kernel/routing/rules.ts:155` | Oval height | Keep | Routing trade callout. |
| `kernel/routing/rules.ts:157` | Round diameter | Keep | Routing trade callout. |
| `kernel/routing/rules.ts:162` | Pipe nominal size | Keep | Routing trade callout. |
| `kernel/routing/rules.ts:165` | Conduit trade size | Keep | Routing trade callout. |
| `kernel/view-mapping/mapping.ts:160` | Travel along section | Convert | Existing move preview reports measured displacement. |
| `kernel/view-mapping/mapping.ts:160` | Vertical travel in section | Convert | Same move preview. |
| `kernel/view-mapping/mapping.ts:162` | East-west travel | Convert | Same move preview in plan. |
| `kernel/view-mapping/mapping.ts:162` | North-south travel | Convert | Same move preview in plan. |
| `kit/kit-drafting.ts:1190` | `overlapAreaMm2` in text overlap report | Keep | Area in mm². The matcher counts the prefix. |
| `kit/kit-parts.ts:386` | Generated work-plane name | Keep | Part-definition name is stored. |
| `kit/kit-parts.ts:437` | Authored rectangle corner dimension | Defer | Model-independent builder validation of definition dimensions. |
| `kit/kit-parts.ts:437` | Rectangle height and dimension suffix | Defer | Same validation, including the width in the sentence. |
| `kit/kit-parts.ts:480` | Authored polygon corner dimension | Defer | Model-independent builder validation of definition dimensions. |
| `kit/kit-plumbing.ts:1765` | Skipped cleanout station, overlap or missing segment | Convert | Measured station in prose. The existing overlap-clearance distance in the same note uses the same formatter. |
| `kit/kit-plumbing.ts:1771` | Skipped cleanout station, nearby fitting | Convert | Measured station in prose. |
| `kit/kit-plumbing.ts:1787` | Skipped cleanout station, accessory refusal | Convert | Measured station in prose. |
| `kit/reference-entries.ts:756` | Troffer tile-centre x | Defer | PR #412 overlap. |
| `kit/reference-entries.ts:756` | Diffuser tile-centre x | Defer | PR #412 overlap. |
| `kit/reference-entries.ts:854` | Effective view-range top | Defer | PR #412 overlap. |
| `kit/reference-entries.ts:1533` | Ceiling elevation in reference example | Defer | PR #412 overlap. |

Totals are **15 convert, 21 keep, 14 defer**. The shrink-only update removes the seven entries whose last matches were converted.

## Built-in lint inventory

**Read and design.** The ratchet omits `packages/bim-lint/src`. The table covers the measured-length prose found there, including text assembled indirectly. Line references are to pinned upstream.

| Source | Inventory and decision |
| --- | --- |
| `rules/packs/coordination.ts:140–145, 225–226` | Convert hard and self clash penetration, the minimum move, soft clearance, measured gap, and extra room. Use the finer formatter for small soft gaps. Minimum move and extra-room values round up. |
| `rules/packs/placement.ts:198–199` | Convert distances past room/building edges and the suggested minimum move. Keep the existing one-foot addition to the one-decimal-foot recommendation. |
| `rules/packs/placement.ts:236–237, 264–265, 295` | Convert floating gap, supporting elevation, curb/lower hints, burial depth, raise hint, and the no-ceiling reach. The latter uses the existing 150 mm search radius that was described as 6 inches. |
| `rules/packs/spatial.ts:96, 143–144, 234, 245–246` | Convert clearance penetration and zone depth, dedicated-space reach, linked-host movement and top, and the lower-to-host hint. The supplied `hostState` label already uses model units. |
| `rules/packs/envelope.ts:814–819` | Convert opening span start/end, wall length, sill, head, and host top in bounds messages. |
| `rules/packs/typicals.ts:120–121` | Convert intake-to-exhaust distance and the two existing separation bounds from their rule constants. Keep the hint's `spacing_ft` field name. |
| `rules/packs/systems.ts:158–177` | Convert outlier run length, elevation offset, crop dimensions, and crop movement. Keep the duct-width input cue in inches and explicit feet/mm tool-input instructions. `open-validation-issue` already supplies model settings to the routing formatter. |
| `rules/connector-integrity.ts` | Connector-diagnostic wording is forwarded from the kernel. Defer the mixed nominal/physical profile labels as recorded in the ledger. Coordinates are structured feet values. |
| `engine.ts:374–375`, `block.ts:140` | Convert the supporting host elevation. Defer the compact nearby-item distance wording because the block receives an already rounded public `distanceFt`, and faithfully formatting the original measurement would require carrying a separate value to this byte-capped response. Keep `distanceFt` and `radius_ft`. |
| `rules/format.ts` | Keep exported legacy helpers for downstream compatibility. Built-in measured-length findings no longer call `inches` or `feetInches`. |
| `rules/packs/documents.ts`, `requirements.ts`, `questions.ts` | No additional measured-length prose. Field names, identifiers, comparison tolerances, and structured locations retain their original units. |

**Design.** Formatting is applied to messages, hints, and summaries. Rule thresholds and formulas, authored geometry, canonical values such as `atMm`, lint locations, and hint tool IDs use the existing paths. Nominal run labels within converted sentences still use the existing label formatter. The drawing's own text and unit-bearing command arguments keep their existing contracts. The existing `unitSystemOf` fallback applies to older models. The element-only `linkedCopyReview` API also retains its original metric default for callers that omit units. There are no new formatter profiles or rule versions.

## Verification

**Ran.** Root install succeeded with Node `v24.22.3` and npm `11.19.1`. npm reported peer and install-script notices. The repository lint command passed, including the 37-package OSS boundary check. TypeScript and generated-doc checks passed. The ratchet passed both regeneration and normal assertion. Recomputing the old and new dictionaries confirmed that no path count increased.

```sh
npm ci --cache /tmp/r257-npm-cache --no-audit --no-fund
R257_LENGTHS_WRITE=1 npm test -- --runInBand packages/bim-kernel/__tests__/r257-lengths-in-display-units.test.ts
npm run lint
npm run typecheck
npm run docs:check
bash scripts/bim/check-proof-pack-commits.sh 9b080262c593e3af50f94f5bdf02250dbf7b8629 HEAD
git diff --check
```

**Ran.** 38 suites and 270 tests passed. The warm lint-engine test commits the settings change in each direction and rechecks with the same engine. It compares IDs, rule, severity, elements, linked data, fix tool and coordinates, and checks that the settings-only edit adds or resolves no findings. Both settings accept the same subsequent move with equal changed IDs, elements and connections. Kernel tests compare the crop refusal code and element IDs and the linked-copy row data in both units. The cleanout regression exercises the missing-segment skip with a synthetic proposal and compares its canonical station, result and no-edit outcome.

```sh
npm test -- --runInBand \
  packages/bim-lint \
  packages/bim-kernel/__tests__/agent-ergonomics.test.ts \
  packages/bim-kernel/__tests__/d16b-printed-linked-dimensions.test.ts \
  packages/bim-kernel/__tests__/c7c-ceiling-kind.test.ts \
  packages/bim-kernel/__tests__/c7c-make-from-space-height.test.ts \
  packages/bim-kernel/__tests__/view-mapping.test.ts \
  packages/bim-kernel/__tests__/levels.test.ts \
  packages/bim-kernel/__tests__/r257-lengths-in-display-units.test.ts \
  packages/bim-kernel/__tests__/r257-refusals-in-display-units.test.ts \
  packages/bim-script/__tests__/cleanout-proposer-system.test.ts \
  packages/bim-script/__tests__/r257-kit-refusals-in-display-units.test.ts \
  packages/bim-editor/__tests__/message-units-dialog.test.tsx
```

**Ran.** On the synthetic Showcase, headless Chromium used Manage → Model settings → Message units to save metric and then imperial. Live dev MCP used `bim_script_reference`, `bim_check_output` and `bim_run_script` with `checks.clashes(ctx, { scope: "all", ruleset: "coordination", detail: "full", types: ["hard", "soft", "placement"], maxFindings: 12 })` before, between and after the flips. All 12 returned findings kept their structured fields and fix tool, and the final imperial array was identical to the first.

| Live finding | Imperial | Metric |
| --- | --- | --- |
| `clash-hard:dcw-main-s7\|kitchen-l1` | `passes 0'-0 15/16" into Casework` | `passes 24 mm into Casework` |
| Minimum move hint | `at least 0'-1 1/2"` | `at least 37 mm` |
| Structured location | `Level 1, x_ft 18.4, y_ft 14.6, z_ft 3` | `Level 1, x_ft 18.4, y_ft 14.6, z_ft 3` |

**Ran.** All three previews of the same synthetic thickness edit returned `previewed` with the same step and change counts. `bim_apply_output` returned `saved` at local revision 960. The browser harness compared the findings and previews successfully, then exited nonzero because its status assertion omitted the server's `saved` value. A separate successful MCP readback verified that revision and the wall's canonical `thickness` of 225 mm. Only the local synthetic fixture received this edit.

```sh
BIM_DEV_BIND_HOST=127.0.0.1 BIM_DEV_PORT=3000 BIM_DEV_EDITOR=lazy npm run demo:showcase
node packages/bim-mcp/bin/mutinybim-mcp.mjs --http --port 3333 --model-server ws://127.0.0.1:3000/sync --model showcase-demo --approve auto
npm install --prefix /tmp/r257-browser --cache /tmp/r257-npm-cache --no-save --no-audit --no-fund playwright-core
node /tmp/r257-browser/live.cjs
node /tmp/r257-mcp-readback.cjs
npm test -- --runInBand packages/bim-kernel/__tests__/d16b-printed-linked-dimensions.test.ts packages/bim-kernel/__tests__/r257-lengths-in-display-units.test.ts
```

The temporary browser harness used Playwright Core 1.65.2 and the Cloud installation of Chromium. It opened `/m/showcase-demo?view=plan&name=DisplayUnitSweep`. The readback script used `ctx.model.get("w-l1-core")` in a read-only MCP run and checked `/debug/head?model=showcase-demo`. The final focused rerun passed both suites and all six tests.

**Ran.** The ceiling-height, dedicated-zone, and grid-equivalence timing suites each passed in isolation (10 tests in total). The 250,000-element ceiling read reported 3.27 ms p50 and 6.00 ms p95 for 1,000 warm reads. The final linked-copy change also passed targeted ESLint.

```sh
npm test -- --runInBand packages/bim-kernel/__tests__/c7c-ceiling-height-perf.test.ts
npm test -- --runInBand packages/bim-lint/__tests__/r5z-dedicated-derived-zone.test.ts
npm test -- --runInBand packages/bim-lint/__tests__/p9-grid-equivalence.test.ts
npm exec -- eslint packages/bim-kernel/src/reference-geometry/linked-copies.ts packages/bim-kernel/__tests__/d16b-printed-linked-dimensions.test.ts
```

**Unverified coverage.** The standalone Coordination panel attempt did not reach a visible finding count, so live findings evidence comes from the script entry point. The 38-suite run covers the changed rule packs and representative default, routing, crop, linked review, ceiling and level paths. The interactive linked-copy review, section dragging, the other cleanout skip branches and byte-cap boundary cases in compact edit summaries were not individually driven live. The pre-existing 2 KB compact-response cap can affect how much text the response shows. The full workspace Jest suite and complete performance gate were outside the targeted run.
