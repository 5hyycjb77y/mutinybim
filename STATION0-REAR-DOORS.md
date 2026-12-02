# Station 0 rear-door AirflowNetwork regression

- **read** Production base `dot/maxx-polar-vortex` was pinned at `e1e119b7db0fde2ea46c9ec2dae76dde3b4d4891`. The independent X2 reproduction is `942402aa283846742e16aafb517ae3de1b243266` on `dot/station0-repro`.
- **ran** Regression-only `5ad469d4639e9fa9901870e758712bd4e1489c1b` exited 1. The 3-, 5- and 7-bay models with `rearDoors=false` completed both sizing and the closed ideal-loads weather case with zero severe errors. The AFN runner raised `StopIteration` at the `_rear-1` lookup before the first native pressure run. Direct sectional probes failed at the same lookup. All three rear-door-on controls passed.
- **design** Keep the front crack on the first apron door's host wall. When the first rear door is absent, put the second crack on the exterior bay wall across from that apron wall, using their matching x intervals in model coordinates. When the rear opening exists, use its host wall.
- **ran** Fixed code was tested at `9a14b9b6e6e8ce99e3182b007b564e3aa7225794`. The setup script checked the public downloads, and the native engine reported `26.1.0-6f2e40d102` on Linux x86_64. The solver weather was the synthetic `vortex.epw` with SHA-256 `c735d4465c6dd897b196842b4bba2c8cc31244f4bac7eed02ad8473b2a095f96`. The environment used Node 24.22.3 and Python 3.12.14.

## Paired AirflowNetwork results

**ran** Each call uses the same door type's closed reference and a heater sized at 1.2× that variant's native bay load. Cells give minimum bay temperature in °C and incremental gas in kWh for a single call. See the test output folders for complete case epJSON, native completion logs and JSON results.

| Bays | Rear doors | Bifold before | Bifold after | Sectional before | Sectional after | After severe errors across four AFN runs |
| ---: | --- | --- | --- | --- | --- | ---: |
| 3 | Off | Setup stopped | -6.54 / 22.53 | Setup stopped | -9.15 / 25.97 | 0 |
| 3 | On | -6.50 / 22.59 | -6.50 / 22.59 | -9.17 / 26.00 | -9.17 / 26.00 | 0 |
| 5 | Off | Setup stopped | -0.22 / 28.98 | Setup stopped | -2.83 / 34.05 | 0 |
| 5 | On | -0.02 / 28.88 | -0.02 / 28.88 | -2.69 / 33.80 | -2.69 / 33.80 | 0 |
| 7 | Off | Setup stopped | 3.66 / 32.53 | Setup stopped | 1.22 / 38.51 | 0 |
| 7 | On | 3.95 / 32.44 | 3.95 / 32.44 | 1.46 / 38.34 | 1.46 / 38.34 | 0 |

- **ran** All six variant runs passed the regression after the fix. Rear-door-off cases completed 12 pressure runs with zero severe errors. The generated AirflowNetwork inputs kept the cracks on the first bay's apron and opposite exterior wall in every case.
- **ran** Each variant's compiled geometry and sizing data matched before and after. For the three rear-door-on controls, all 12 pressure-run epJSON files and the three result JSON files matched byte for byte.
- **ran** `npm run maxx:polar-vortex -- --fresh` completed 61 native runs with zero severe errors on each side. `REPORT.md` and every tracked `maxx-out` artifact matched byte for byte across the runs and against the pinned base.

## Reproduce the pair

**ran** Install dependencies with a writable npm cache and prepare the pinned engine and weather. Run the commands below at the regression-only commit and again at the fixed commit. Give the regression a new output directory each time. Its exit status is 1 at the regression-only commit and 0 at the fixed commit.

```sh
npm_config_cache="$PWD/.maxx/npm-cache" npm ci
bash scripts/maxx-setup.sh
python3 scripts/maxx/test_rear_doors.py /path/to/new-results-directory
npm_config_cache="$PWD/.maxx/npm-cache" npm run maxx:polar-vortex -- --fresh
```

**ran** The baseline export suite `packages/bim-pack-thermal/__tests__/polar-vortex-export.test.ts` passed eight tests. Unverified coverage includes Node 22, X2's rotated and thinner-wall variants, and the full repository suite.
