# Integration and setup

## Airflow lane handoff

**Ran** — Created `dot/maxx-airflow` on `5hyycjb77y/mutinybim` from `dot/maxx-polar-vortex` at `e1e119b7db0fde2ea46c9ec2dae76dde3b4d4891`. The cloud checkout is `/workspace/mutinybim`. `BRIEF.md` contains Part 2 (SHA-256 `ef77d593a67894de574be913c4e4000c89107145cb0105cb5ee6a88431131b51`). `STATUS.md` contains the single heading `# Status`.

**Ran** — On Debian 13 x86-64, `bash scripts/maxx-setup.sh` completed from an empty tool cache in 21.5 seconds. The executable printed `EnergyPlus, Version 26.1.0-6f2e40d102`. The release archive matched SHA-256 `b651f4197bfc147a0f66dc92c58895d1748bdadb7a0288145fa9d50375edfbca`.

**Ran** — Installed the Debian `openfoam` package under `.maxx/`. In a new shell, `source .maxx/activate` exposed the tools. `blockMesh` built a synthetic one-cell cube, `checkMesh` returned `Mesh OK.`, and `buoyantPimpleFoam -help` reported OpenFOAM 1912, patch 200626.

**Ran** — Python 3.12.14 imported NumPy 2.3.5, SciPy 1.17.0 and Matplotlib 3.10.8. A numerical integral and an in-memory PNG render passed. The setup generated 72 synthetic hourly weather records at −38 °C and 25 km/h. The EPW SHA-256 was `c735d4465c6dd897b196842b4bba2c8cc31244f4bac7eed02ad8473b2a095f96`.

**Design** — Start each new shell in the checkout with `source .maxx/activate` to use `energyplus`, `python3` and the OpenFOAM commands by name. Setup uses the existing synthetic weather generator as its sole weather source. It allows 1,190 seconds for OpenFOAM plus five seconds to terminate. If the install fails, setup reports the exit code and leaves the Python method available.

**Read** — This session's Cloud status showed public internet access enabled and enforced. The instance has no saved source configuration, and its settings tool exposes no install-script field.

**Design** — For automatic startup in a future private lane environment, open **Settings → Codex Cloud → Environments → Create environment**. Select `5hyycjb77y/mutinybim` at `dot/maxx-airflow`, mounted at `/workspace/mutinybim`. Set **Scripts → Install script** to `cd /workspace/mutinybim && bash scripts/maxx-setup.sh`. Under **Public internet access**, turn **Enable all public internet access** on for setup. Choose **Only me** under **Who can use**, then **Save draft → Publish**. [Cloud environment settings](https://learn.chatgpt.com/docs/environments/cloud-environments)

**Ran** — The five Debian archive digests matched the signed APT index. The Python entries identify the executable and the installed distributions' file manifests.

| Input | Version | SHA-256 |
| --- | --- | --- |
| `openfoam` | 1912.200626-3+b1 | `79959979587cae196dc92024e97501dc244768e1a36d75858776cb1fd49d386c` |
| `libopenfoam` | 1912.200626-3+b1 | `3ee623d08b2eb38caa06aa1bf608f7df83ef858d79fe010a70be70089a046ce6` |
| `libboost-system1.83.0` | 1.83.0-4.2 | `a453edc44ae53303495d6e123b3ea659431849dd52b075459518cfffc49ff179` |
| `libptscotch-7.0` | 7.0.7-1 | `65bde098d6c2a9c5a90063defc30427eec4d39d9ea8fa1059e949b3f83300b90` |
| `libscotch-7.0` | 7.0.7-1 | `583198da3cf00d222fc033204bfa3927dfe32048e64b178d03e1bb3fc9d622ae` |
| Python executable | 3.12.14 | `fa67443527ed9647f760d807e2a38f26340757123e643c4639cf273ed15d5ea7` |
| NumPy `RECORD` | 2.3.5 | `6b617ed2ee8397bdd738aa4e7d9985308d9481f21e372c0cfb657679a3288a9c` |
| SciPy `RECORD` | 1.17.0 | `94900eedcc86c473afe4836110d54baef222f0c57218d725902c9aa6ab10ff73` |
| Matplotlib `RECORD` | 3.10.8 | `4db32a5ad840368f9dc0a1ea535c16577264712f904110a78d823d1370bf424f` |

## Polar-vortex setup history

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

**Ran — full reproduction.** `npm run maxx:polar-vortex -- --fresh` rebuilt the station, forced every native solver execution, and regenerated the report and hinge loads. The pre-stretch sizing, validation, scenario summaries, minute traces, door curve and both PNGs matched their committed bytes. All prior fields of the detailed motion JSON also matched after adding the per-pose jamb angles. A second invocation of the exact command `npm run maxx:polar-vortex` reproduced every published simulation output and the report byte for byte. The 39 traces contain 168,480 unique consecutive minute records.

## Full Jest comparison

**Ran** — Root `npm test -- --maxWorkers=2` completed on both checkouts. The integration run used setup commit `9f92fb6df4050a740d42d51441711d197b88d3d4`, whose application code is the pinned merge `d61f48b`. The two runs overlapped on a Cloud worker limited to four CPU cores and 16 GiB of memory. Their raw results include time limits and worker terminations.

| Checkout (ran) | Suites passed / failed / skipped | Tests passed / failed / skipped / todo |
| --- | --- | --- |
| Integration | 1,090 / 14 / 21 | 7,586 / 16 / 60 / 1 |
| Plain main `bd888e9` | 1,075 / 8 / 21 | 7,278 / 6 / 60 / 1 |

**Ran — dependency control.** Both root installs left `postgres` unresolved for `authority-units` and `native-migrations`. In a separate checkout of the integration merge, `npm ci --prefix services/bim-authority` installed the service’s own lockfile. The same two suites then passed all 38 tests. The original full-run counts above retain the root-install outcome.

**Ran — isolated replay.** The 18 files that failed on either checkout were then run serially, first on the integration and then on plain main. Both replays kept the original root-only installation. The full-run column names the checkout that logged the failure. Isolated whole-suite verdicts are shown in integration / main order. [Full and isolated assertion results](maxx-out/base-tests.json)

| Suite | Failed in full run | Isolated integration / main | Observed cause |
| --- | --- | --- | --- |
| [firm-part-restart](packages/bim-devserver/__tests__/firm-part-restart.test.ts) | Both | passed / passed | The demo process exited during the 30-second startup window in both full runs. |
| [c5e-element-upgrade](packages/bim-kernel/__tests__/c5e-element-upgrade.test.ts) | Integration | passed / passed | A 250,000-element edit took 35.5 ms against a 25 ms limit in the integration run. |
| [q7-qto-perf](packages/bim-kernel/__tests__/q7-qto-perf.test.ts) | Main | passed / passed | The OS terminated a plain-main Jest worker during the quantity-takeoff suite. |
| [r257-lengths-in-display-units](packages/bim-kernel/__tests__/r257-lengths-in-display-units.test.ts) | Integration | failed / passed | The integrated thermal compiler adds one raw-mm string for a material identifier. The existing display-unit check allows zero in that file. |
| [r7-proposer-point](packages/bim-kernel/__tests__/r7-proposer-point.test.ts) | Integration | passed / passed | The indexed 250,000-element room query took 205.4 ms against a 200 ms limit in the integration run. |
| [rich-text-notes](packages/bim-kernel/__tests__/rich-text-notes.test.ts) | Integration | passed / passed | The integration layout benchmark took 21.9 ms against its 16 ms limit. |
| [store](packages/bim-kernel/__tests__/store.test.ts) | Integration | passed / passed | The OS terminated an integration Jest worker while this suite was assigned to it. |
| [advance-property](packages/bim-lint/__tests__/advance-property.test.ts) | Main | passed / passed | The OS terminated a plain-main Jest worker during the incremental-lint property suite. |
| [private-notes-and-type-provenance](packages/bim-mcp/__tests__/private-notes-and-type-provenance.test.ts) | Integration | passed / passed | Three core-tool assertions exceeded the 20-second timeout under the integration workload. |
| [script-governance-coordination](packages/bim-mcp/__tests__/script-governance-coordination.test.ts) | Main | passed / passed | The supersede/detail preview exceeded the 20-second timeout in the plain-main full run. |
| [script-sent-once](packages/bim-mcp/__tests__/script-sent-once.test.ts) | Integration | failed / passed | The serialized combined script index was 10,132 characters against a budget below 10,000. |
| [c5v-landxml-cutfill](packages/bim-pack-civil/__tests__/c5v-landxml-cutfill.test.ts) | Main | passed / passed | The large terrain calculation took 619 ms against its 500 ms limit on plain main. |
| [photometrics](packages/bim-pack-electrical/__tests__/photometrics.test.ts) | Integration | passed / passed | The lighting evaluation took 444 ms against its 300 ms limit in the integration run. |
| [c5x-two-bay-frame](packages/bim-pack-structural/__tests__/c5x-two-bay-frame.test.ts) | Integration | failed / passed | Deleting F2B yielded no C2B finding. With no previous model, the changed reader logic from cd854fc treats an absent ID as a pending addition. The harness calls the same scoped check after deletion. |
| [reference-declarations-complete](packages/bim-script/__tests__/reference-declarations-complete.test.ts) | Integration | failed / passed | The joined kit uses seven missing declaration names, three for space boundaries and four for psychrometrics and multizone ventilation. |
| [x11-runner-conformance](packages/bim-script/__tests__/x11-runner-conformance.test.ts) | Both | failed / failed | The Node 24.22.3 child reported a 256 MB heap limit against the fixture’s requested 64 MB. Its early error also affected the surrounding conformance checks. |
| [authority-units](services/bim-authority/src/__tests__/authority-units.test.ts) | Both | failed / failed | Root install cannot resolve the service-local postgres dependency. The additional service install passed the control described above. |
| [native-migrations](services/bim-authority/src/__tests__/native-migrations.test.ts) | Both | failed / failed | The migration module imports the same service-local postgres package. The service-lockfile control passed. |

**Ran — repeatable differences.** Seven of the eighteen files still failed on the isolated integration and three failed on isolated main. Four failed only on the integration. They cover the thermal material identifier, the script index length, scoped footing deletion and missing kit declarations. Eleven files passed in isolation on both checkouts.

**Ran — final study branch.** Typecheck, lint, docs freshness (24 files) and all 70 focused tests passed after the last source change. The eight export repros passed here and failed individually on the pinned integration control.

**Ran — phase checkpoints.** The six primary pushes and both stretch results are preserved in order. [P1 station](https://github.com/5hyycjb77y/mutinybim/commit/f18c2dcd3fa8bed9e0f04aa0583a2fdb3450b4d8) · [P2 motion](https://github.com/5hyycjb77y/mutinybim/commit/dc8dae9090707e5c4f351c9694ee0596270f6f86) · [P3 sizing](https://github.com/5hyycjb77y/mutinybim/commit/ee68d6e987f2c88a859bbd49af0ac0c7c88aae4e) · [P4 calls](https://github.com/5hyycjb77y/mutinybim/commit/e2672d7fc8a2d7c0b533d34b81009909a6ae2df9) · [P5 validation](https://github.com/5hyycjb77y/mutinybim/commit/3a1631fb1ccaed882bf956ce0271e5f613f7f0fa) · [P6 report](https://github.com/5hyycjb77y/mutinybim/commit/d6079b281c18a48d43a0abb9c9e049e28eca0f9c) · [Stretch](https://github.com/5hyycjb77y/mutinybim/commit/3ca752a630c12fca231d9bfa16e70e016e902fb2) · [Native schedule verification](https://github.com/5hyycjb77y/mutinybim/commit/10cd3ee37d8af34982d7287a7bb2f238db9e80d3)
