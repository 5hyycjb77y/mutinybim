# Receiving perf-gate scope

**Read.** At `b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71`, the `perf:suites` manifest does not list `packages/bim-kernel/__tests__/rich-text-notes.test.ts` or `packages/bim-pack-electrical/__tests__/photometrics.test.ts`. The manifest distinguishes the exact Jest files it runs from other tests in the same package. [Suite manifest](../../tools/perf/run-perf-suites.cjs#L21) · [npm entry point](../../package.json#L45)

**Read.** The Perf gate workflow is invoked on pull requests. Its in-job scope check skips measurement for an electrical-only pull request because `packages/bim-pack-electrical/` is outside the path expression. A manual dispatch takes the workflow's full-gate path. [Workflow scope](../../.github/workflows/perf-gate.yml#L59) · [Receiving steps](../../.github/workflows/perf-gate.yml#L107)

**Design.** Moving either timing cutoff requires adding the exact benchmark to the receiving entry point and verifying an explicit run that selects it. For an electrical-only change, expand the measured path scope or explicitly dispatch the receiving workflow. When a cutoff depends on an absolute budget, verify the run's budget mode as well as the selected benchmark.

**Unchecked.** Hosted dispatch, benchmark selection after a proposed move, and calibrated execution. The separate PID lifecycle findings remain in `FLAKES.md`.
