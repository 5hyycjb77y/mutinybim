# L8b · PR #335 v3 suite

**design** Kenny can take v3 onto pinned #335 and #355 for the behavior exercised here. Main integration still needs the shared conflict resolution, fixes for the footing lint and script declarations, and a completed typecheck. **ran** v3 merged cleanly into #355, passed the stack tests after a scratch lockfile refresh, and changed F4 from one exported door to five.

## Heads

**read** Pinned upstream main `bd888e90166e85b39e9d499e2690d1be12ba01a8`, #335 `cd854fc16e750cd057528b4379d51f63ba9e11c6`, fork v3 `0312dfaa21f1a810aa769563b7c93c484cf39630` (one commit atop #335), and #355 `7c4c92f3dca85ac9f074505317bd75edd1fccd78`.

| Trial | Exact tested HEAD (**ran**) |
| --- | --- |
| Main + #335 + v3 | `2f67a2fe3bfc7982e55065aa65d636113ed3bf6f` |
| Main + #335 control | `1deb32f121b4a2ccfdb2b870d234db4dd34607fa` |
| #355 + v3 | `59c2c15cfca4e3810594364e492ad9cfcf191b21` |
| #355 control | `7c4c92f3dca85ac9f074505317bd75edd1fccd78` |

## Main

- **ran** Both raw merges conflicted in the same nine files. The same scratch resolution retained CRS and geographic/climate settings, both protocol feature sets, both slice behaviors and both lint-order filters. The generator rewrote the three conflicted reference files. The two resolved trees differ only in the boundary extractor and its tests. See [the resolution script](evidence/resolve-main.py).
- **ran** Root and authority `npm ci`, lint and `docs:check` passed on both. Canonical `npm run typecheck` exited 137 with SIGKILL on both, including when run alone. After reconnect, full-project retries on Node 22.23.5 with a 2,750 MiB old-space cap each reached the 180-second limit (exit 124) with no diagnostics. Full-project typecheck remains unverified on both heads.
- **ran** Full Jest on the v3 trial (Linux, Node 24.22.3, CI's relative performance budget) reported 1,082 suites passed, 20 skipped and 8 failed. All 33 analytical-boundary tests passed, and photometrics passed. The product failures reproduced on the control. `c5x-two-bay-frame` S-10 lacked the `C2B` finding after deleting `F2B`. `reference-declarations-complete` reported missing `SpaceAnalyticalBoundaries`, `BuildingSpaceBoundariesReport` and `EnvelopeAuditReport` in two assertions.
- **read** #335's lint engine treats a missing changed ID without a previous model as a pre-edit creation. S-10 uses that same API shape for a deletion.
- **ran** Runner conformance reproduced the same three failures on both heads under Node 24. All four tests passed on both under CI's Node major (22.23.5). Five full-run suites lost workers to SIGKILL. Isolated replays passed script refusals, providers and scale-equivalence on both heads, skipped opt-in C5S on both, and passed Q7 with v3. The Q7 control passed all three tests on the isolated Node 22.23.5 retry with a 1,300 MiB old-space cap.

## #355 and F4

- **ran** The v3 merge was conflict-free. Committed `npm ci` failed on both stack heads because the lockfile lacks `@permitzip/bim-pack-thermal@0.2.0`. The [scratch lock refresh](evidence/thermal-workspace-lock.patch) added only that workspace. All seven stack test files passed on both heads (89 tests), including both thermal package suites.
- **design** The independent F4 used five equal 4,940 mm south-wall bays with centered overhead doors. The 24,700 × 17,935 mm drawn space was 7,700 mm high on one level with 200 mm walls.
- **ran** The [fixture](evidence/f4-thermal-export.ts) saved the model through MCP check/run/apply and exported bytes through the registered `thermal.epjson` target. #355 exported one door. With v3 it exported five 4,267 × 4,267 mm doors on five distinct exterior wall faces. Both outputs passed the pack's structural epJSON validator. Actual EnergyPlus acceptance remains unverified. To replay, copy the fixture into `packages/bim-pack-thermal/__tests__/` on a #355 scratch tree and run `node --import tsx packages/bim-pack-thermal/__tests__/f4-thermal-export.ts` from its root.
