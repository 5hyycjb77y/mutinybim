# Openings differential

**Ran.** At `755dd7db13b7a621100a80aafcf66f42b8547541`, Python and the public `runPackLint` entry matched on all 24 gate doors. Both emitted all 14 rule IDs across the corpus. The generated run covered 4,096 random doors from seed `0x437` and 271 fixed probes. Of those 4,367 cases, 958 differed in at least one finding and 485 differed in highest severity. Neither side crashed. The stock demo also caught each of its 14 mistakes exactly once. All 1,332 differing finding occurrences have a disposition and a smallest reproducing subset of the case's mutations, across 102 distinct witnesses.

**Read.** The twin takes its rule semantics from the package README, the draft PR body, and the synthetic fixture data exported to JSON. The driver uses the public entry and fixture builders. The package's `src/` was not read or changed. [Package README](https://github.com/5hyycjb77y/mutinybim/blob/755dd7db13b7a621100a80aafcf66f42b8547541/packages/bim-pack-openings/README.md) · [Draft PR #437](https://github.com/permitzip/mutinybim/pull/437)

**Design.** Each generated case starts with one clean synthetic door, one wall and one hardware record. Some probes inject malformed stored values after fixture construction to exercise the lint reader. The comparison uses multisets of rule ID, severity and complete finding ID. A case's verdict is clean or its highest severity. Minimization removes mutations from the case and replays subsets, so “smallest” means fewest mutations relative to the shared baseline.

Run from the repository root after installing the locked Node dependencies.

```sh
python3 -B tools/openings-twin/compare.py --minimize --json /tmp/openings-twin.json
python3 -B tools/openings-twin/compare.py --mutate exit-table-rows/text-cell
```

**Ran.** The full run exits 1 to signal the differences. The JSON contains every disagreement, its disposition and its replayable mutation labels. Pass one `--mutate` per label to print the exact synthetic door and both results. Where a table row carries several mutations in the report, the labels apply together.

| Disposition | Minimal mutation labels | What the replay shows |
| --- | --- | --- |
| Add-on bug | `rating-table-rows/text-cell` or `exit-table-rows/text-cell` | A nonnumeric cell in an unused row does not stop lint from using the table. Null and negative cells in unused rows also reproduce this. The PR says stored tables are re-read with the save checks and describes whole-table refusal. |
| Add-on bug | `exit-table-rows/conflict` | A conflicting duplicate at the unused first threshold does not stop lint from using the exit table. The PR records exact agreement between duplicate rows as the intended rule. |
| Spec ambiguity | `rating/half` or `rating/8-hours` | The README leaves the accepted time grammar and hour ceiling open. Python accepts the simple fraction and the 8-hour string. Lint flags both as unreadable. |
| Spec ambiguity | `wall/near-row` or `width/near` | Python uses exact comparisons. Lint accepts the near-match to a rating row and the tiny width shortfall. The docs give no comparison tolerance. |
| Spec ambiguity | `rating-table-unit/missing` or `exit-table-unit/case` | Lint accepts an omitted unit or uppercase unit spelling in these probes. The docs leave defaults and case normalization open. |
| Spec ambiguity | `exit-table-swing/invalid` + `load/last` | Lint continues to check width at the selected threshold when an unused row has a numeric swing flag of 2. The fixture example illustrates 0 and 1. The README leaves the valid domain and refusal behavior for other numeric flags open. |
| Spec ambiguity | `direction/case` | Lint accepts a lowercase direction and also accepts padding. The README gives uppercase examples without spelling out normalization. |
| Spec ambiguity | `operation/missing` or `handing/null` + `set-handed/left` | Lint can use a single-swing or left-hand default for unreadable stored fields. The docs do not say when defaults apply. |
| Spec ambiguity | `operation/both` + `direction/missing` | The two-way door passes lint's swing check with no egress direction. The README describes both the two-way exception and the missing-direction diagnostic without specifying which takes precedence. |
| Spec ambiguity | `width/null` | Lint reports a width shortfall from zero. Python reports that the width check could not run. The README does not specify how missing or malformed nominal width is represented. |
| Spec ambiguity | `load/blank` | Lint treats a blank load as absent. Python treats it as supplied but nonnumeric. |
| Spec ambiguity | `load/zero` + `set-mechanicalLock/special` | Lint runs the lock check while also reporting an invalid load. The README leaves lock eligibility open when a load is present but invalid. |
| Spec ambiguity | `set-egressSide/free` | Lint refuses the hardware record because it specifies an egress side without an electrified lock. The README states the converse requirement. |

**Ran.** The two add-on bug families account for 235 differing finding occurrences across 208 doors. They reproduce from a clean door with a single table change. The first twin draft treated malformed hardware records as readable field by field. That was a twin bug under the PR's unreadable-set rule. The twin now checks whether the synthetic record is readable before applying hardware rules.

**Did not check.** Save-command validation for each malformed snapshot, per-edit lint, finding-message equivalence, release paths, editor integration, performance, the full repository suite, or real openings.
