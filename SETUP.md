# Integration and setup

**Ran** — Created `dot/maxx-polar-vortex` on the fork from upstream main `bd888e90166e85b39e9d499e2690d1be12ba01a8`. Three local two-parent commits preserve the specified histories.

| Piece (read) | Source SHA (ran) | Local merge (ran) |
| --- | --- | --- |
| #335 including collinear joins | 0312dfaa21f1a810aa769563b7c93c484cf39630 (upstream head cd854fc16e750cd057528b4379d51f63ba9e11c6) | 0bc757f |
| #305/#355 thermal stack | 7c4c92f3dca85ac9f074505317bd75edd1fccd78 | 2e52b3a |
| r4f parts and motion, on fork main 731c1bb31b7a61bfba3979959c99d01a77f5d50a | 01a9d55db87030d0e9bc7e9eb9943961c3fe0323 | d61f48b4afdefc859f34bf605d79c8912860436b |

**Ran — conflict resolutions.** The join merge preserves both CRS and geographic site commands, schemas, metadata edits/clears, kit imports, slice hydration and protocol advertisements. Lint order keeps exclusions for both new rule families. The thermal merge preserves analysis and drawing exports and both mechanical helper imports. The parts merge keeps motion and validation refresh, lint data dependencies and exclusions, motion/thermal availability expectations, script references and both protocol feature arrays. Ran the example generator and docs generator after each merge. No generated file was hand-merged.

**Ran — install and checks.** The pinned thermal stack omitted its workspace link in the npm lockfile. Regenerated the lockfile (15 added lines), then ran clean install successfully with a writable npm cache. Lint and docs freshness passed. Full integration and detached-main Jest suites were started on the same Cloud machine. Final comparison follows when both runs finish.

**Ran — downloads.** `scripts/maxx-setup.sh` verified the Linux x86-64 release archive SHA-256 `b651f4197bfc147a0f66dc92c58895d1748bdadb7a0288145fa9d50375edfbca` and printed `EnergyPlus, Version 26.1.0-6f2e40d102`. Weather archive SHA-256 `3c9a741d81117ede8639c2d4be86254bdbc37ebf3d7e170b390794911e2c4352`, extracted EPW `a038264d7bb9ae4891c790e60f12ddee05cb43a171ad7e993ab26f58fe1431d5`. [EnergyPlus release](https://github.com/NatLabRockies/EnergyPlus/releases/tag/v26.1.0) · [Prairie TMYx archive, 2009–2023](https://climate.onebuilding.org/WMO_Region_4_North_and_Central_America/CAN_Canada/SK_Saskatchewan/CAN_SK_Saskatoon-Diefenbaker.Intl.AP.718660_TMYx.2009-2023.zip)

**Design** — The public EPW is a reference. The synthetic EPW uses three January days at −38 °C, NW wind at 25 km/h, zero solar and steady pressure. The setup script writes both the 72-hour EPW and the matching sizing/run-period objects.

**Ran — unmodified Office smoke.** `node scripts/maxx/smoke.mjs` extracts #355's own Office test fixture, compiles it, and runs the official binary with `-D`. EnergyPlus stopped before simulation with 3 warnings and 1 severe, `Sizing:System: AIRLOOP_DEFAULT references unknown AirLoopHVAC`. The full diagnostic stays under `.maxx/smoke/eplusout.err`.

**Read — reusable Cloud setup.** This instance has internet enabled and no saved source configuration. For a fresh environment, open Settings → Codex Cloud → Environments, select or create the environment for the fork, set the setup command to `bash scripts/maxx-setup.sh`, enable internet for setup, and save/publish. This session ran the command directly.
