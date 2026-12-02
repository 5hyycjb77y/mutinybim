# Integration and setup

**Ran** — Created `dot/maxx-polar-vortex` on the fork from upstream main `bd888e90166e85b39e9d499e2690d1be12ba01a8`. Three local two-parent commits preserve the specified histories.

| Piece (read) | Source SHA (ran) | Local merge (ran) |
| --- | --- | --- |
| #335 including collinear joins | 0312dfaa21f1a810aa769563b7c93c484cf39630 (upstream head cd854fc16e750cd057528b4379d51f63ba9e11c6) | 0bc757f2dbc7d20aa2cbac4bdb187819bf04982e |
| #305/#355 thermal stack | 7c4c92f3dca85ac9f074505317bd75edd1fccd78 | 2e52b3ad2f765d12c778502fc0c31306f264488b |
| r4f parts and motion, on fork main 731c1bb31b7a61bfba3979959c99d01a77f5d50a | 01a9d55db87030d0e9bc7e9eb9943961c3fe0323 | d61f48b4afdefc859f34bf605d79c8912860436b |

**Ran — conflict resolutions.** The join merge preserves both CRS and geographic site commands, schemas, metadata edits/clears, kit imports, slice hydration and protocol advertisements. Lint order keeps exclusions for both new rule families. The thermal merge preserves analysis and drawing exports and both mechanical helper imports. The parts merge keeps motion and validation refresh, lint data dependencies and exclusions, motion/thermal availability expectations, script references and both protocol feature arrays. Ran the example generator and docs generator after each merge. No generated file was hand-merged.

| Merge (ran) | Resolved files and behavior (read) |
| --- | --- |
| #335 | `bim-kernel/src/{commands/site,site}.ts` retains geolocation and CRS data. `bim-script/src/{kit-building,slice}.ts` exposes both. `bim-sync/src/protocol-version.ts` advertises the union. `c6x-lint-order.test.ts` includes both sets of exclusions. Regenerated the reference index, commands and building kit docs. |
| #355 | `bim-kernel/src/index.ts` exports the drawing and analysis APIs. `bim-script/src/kit-mechanical.ts` retains the existing kit plus the thermal-stack imports. Regenerated the reference index. |
| r4f | `bim-kernel/src/command-core.ts` keeps both refresh paths. `bim-lint/src/engine.ts` keeps motion reach and scoped dependency reads. `c6x-lint-order.test.ts` and `rules.test.ts` cover both rule families. `bim-script/src/reference-entries.ts` keeps both reference sets. `bim-sync/src/protocol-version.ts` retains all source features in both arrays. Regenerated the reference index and commands. |

**Ran — install and checks.** The pinned thermal stack omitted its workspace link in the npm lockfile. Regenerated the lockfile (15 added lines), then ran clean install successfully with a writable npm cache. The integrated base passed typecheck, lint and docs freshness (24 files). Both full Jest runs completed. The comparison below uses the same root install procedure on the integrated checkout and detached upstream main.

**Ran — downloads.** `scripts/maxx-setup.sh` verified the Linux x86-64 release archive SHA-256 `b651f4197bfc147a0f66dc92c58895d1748bdadb7a0288145fa9d50375edfbca` and printed `EnergyPlus, Version 26.1.0-6f2e40d102`. Weather archive SHA-256 `3c9a741d81117ede8639c2d4be86254bdbc37ebf3d7e170b390794911e2c4352`, extracted EPW `a038264d7bb9ae4891c790e60f12ddee05cb43a171ad7e993ab26f58fe1431d5`. [EnergyPlus release](https://github.com/NatLabRockies/EnergyPlus/releases/tag/v26.1.0) · [Prairie TMYx archive, 2009–2023](https://climate.onebuilding.org/WMO_Region_4_North_and_Central_America/CAN_Canada/SK_Saskatchewan/CAN_SK_Saskatoon-Diefenbaker.Intl.AP.718660_TMYx.2009-2023.zip)

**Design** — The public EPW is a reference. The synthetic EPW uses three January days at −38 °C, NW wind at 25 km/h, zero solar and steady pressure. The setup script writes both the 72-hour EPW and the matching sizing/run-period objects.

**Ran — unmodified Office smoke.** `node scripts/maxx/smoke.mjs` extracts #355's own Office test fixture, compiles it, and runs the official binary with `-D`. EnergyPlus stopped before simulation with 3 warnings and 1 severe, `Sizing:System: AIRLOOP_DEFAULT references unknown AirLoopHVAC`. The full diagnostic stays under `.maxx/smoke/eplusout.err`.

**Read — reusable Cloud setup.** This instance has internet enabled and no saved source configuration. For a fresh environment, open Settings → Codex Cloud → Environments, select or create the environment for the fork, set the setup command to `bash scripts/maxx-setup.sh`, enable internet for setup, and save/publish. This session ran the command directly.

**Ran — corrected Office control.** The same unchanged Office fixture passed `-D` with the study compiler, three warnings and zero severe errors. Its remaining warnings describe missing thermal mass, unspecified ground temperatures and unused constructions. The Station 0 inputs use their own mass and ground boundary.

**Ran — study verification.** All six relevant thermal, boundary, and envelope Jest suites passed (70 tests including the eight negative controls). An independent run at each bay-count limit retained 13 watertight spaces. One sectional bay without rear doors produced one boundary door and 59 public determinations for 118 edits. Twenty bifold bays with rear doors produced 40 boundary doors and 136 determinations for 272 edits.

**Ran — full reproduction.** `npm run maxx:polar-vortex -- --fresh` rebuilt the station, forced every native solver execution, and regenerated the report and hinge loads. The pre-stretch sizing, validation, scenario summaries, minute traces, door curve and both PNGs matched their committed bytes. All prior fields of the detailed motion JSON also matched after adding the per-pose jamb angles. A second invocation of the exact command `npm run maxx:polar-vortex` reproduced every published output and the report byte for byte. The 39 traces contain 168,480 unique consecutive minute records.

## Full Jest comparison

**Ran** — Root `npm test -- --maxWorkers=2` completed on both checkouts. The integration run used setup commit `9f92fb6df4050a740d42d51441711d197b88d3d4`, whose application code is the pinned merge `d61f48b`. The two runs overlapped on a Cloud worker limited to four CPU cores and 16 GiB of memory. Their raw results include time limits and worker terminations.

| Checkout (ran) | Suites passed / failed / skipped | Tests passed / failed / skipped / todo |
| --- | --- | --- |
| Integration | 1,090 / 14 / 21 | 7,586 / 16 / 60 / 1 |
| Plain main `bd888e9` | 1,075 / 8 / 21 | 7,278 / 6 / 60 / 1 |

**Ran — dependency control.** Both root installs left `postgres` unresolved for `authority-units` and `native-migrations`. In a separate checkout of the integration merge, `npm ci --prefix services/bim-authority` installed the service’s own lockfile. The same two suites then passed all 38 tests. The original full-run counts above retain the root-install outcome.
