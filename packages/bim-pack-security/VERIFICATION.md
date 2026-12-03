# Linux verification

The local branch is `dot/bim-pack-security` in `/workspace/mutinybim`.
At kickoff on 2026-12-03 UTC, public `permitzip/mutinybim` advertised
`d0ce04dbc51962dc09420e692b783103229756a6` for `refs/heads/main`. Both
`HEAD` and `origin/main` in the fresh clone matched it. A later read-only
remote query returned `43d4e9113112a7a07e3f3240b96ffe8e5db1281e`. Every
checkpoint below uses the kickoff pin. All fixture data is synthetic.

## Checkpoints

| Local ticket | Signed-off commit | Working result |
| --- | --- | --- |
| SEC-00 | `3d0a660e647cc1450333b2bf5c69b46f7324bd8e` | Public package entry, contract 1.14.0 conformance, scoped installation and unchanged default tool contributions. The first four focused suites passed 18 tests. |
| SEC-01 | `3235501af754ce59759f3e0d3e558612cbeeae4c` | Bounded explorer, incomplete verdicts, independent TLA+ specifications and runnable emitter. |
| SEC-02 | `256d3c0c83fd24f5bcd2dadcb7fb981a80589276` | Five typed catalog entries, native saves and renames, two form schedules and graph diagnostics. |
| SEC-03 | `25a02c8db81b0540e6fc08458840f6558755a6f0` | Round-trip drop and load/battery arithmetic exercised directly and through the calc registry. |
| SEC-04 | `8672a3b3a521f69c5597e2d3552d247717360a47` | Static 3D sample coverage, aggregate single-observer-loss verdict and a caller-supplied conservative sweep. |
| SEC-05 | `03e510bf4424302f46a6480fa2d5b6e66da56e81` | Single-level Studio geometry, metre conversion, axis handling, inferred-height provenance and local schema round trips. |
| SEC-01 | `bcebcc9b2c0a26ccbd0faf50dfbfdf95896744bc` | Explicit fault-action property, machine-readable review status and repeatable TLC/explorer comparison for both fixtures. |

## Ran

Commands run from the repository root unless a clone path is shown. Tool
versions were Linux x86_64, Node 24.22.3, npm 11.19.1, OpenJDK 21.0.13 and
TLC 2.19 from the TLA+ tools v1.7.4 release.

```sh
git ls-remote https://github.com/permitzip/mutinybim.git refs/heads/main
git clone --depth 1 --single-branch --branch main https://github.com/permitzip/mutinybim.git /workspace/mutinybim
git rev-parse HEAD origin/main
git switch -c dot/bim-pack-security origin/main
npm ci --cache /tmp/mutinybim-npm --no-audit --no-fund --loglevel=error
```

Each new slice had a focused red run before implementation. The public
package import initially failed, then conformance and isolation passed. The
formal, inventory, arithmetic, coverage and Studio suites each exercised
their new entry point before it existed. The final fault-response assertions
also failed before the new property and review field were added.

```sh
npm test -- --runInBand --runTestsByPath packages/bim-pack-security/__tests__/pack.test.ts
npm test -- --runInBand --runTestsByPath packages/bim-pack-security/__tests__/formal.test.ts
npm test -- --runInBand --runTestsByPath packages/bim-pack-security/__tests__/inventory.test.ts
npm test -- --runInBand --runTestsByPath packages/bim-pack-security/__tests__/arithmetic.test.ts
npm test -- --runInBand --runTestsByPath packages/bim-pack-security/__tests__/coverage.test.ts
npm test -- --runInBand --runTestsByPath packages/bim-pack-security/__tests__/studio.test.ts
```

The TLC jar used for these runs was downloaded from the public TLA+ release
and kept outside the checkout. Its locally computed SHA-256 is
`936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`.

```sh
curl -fsSL --max-time 45 -o /tmp/mutinybim-tla2tools-1.7.4.jar https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar
sha256sum /tmp/mutinybim-tla2tools-1.7.4.jar
node --import tsx packages/bim-pack-security/scripts/emit-fixture.mjs counter /tmp/mutinybim-counter
node --import tsx packages/bim-pack-security/scripts/emit-fixture.mjs egress /tmp/mutinybim-egress
java -cp /tmp/mutinybim-tla2tools-1.7.4.jar tlc2.TLC -workers 1 -metadir /tmp/mutinybim-counter/states -config /tmp/mutinybim-counter/SecurityCounter.cfg /tmp/mutinybim-counter/SecurityCounter.tla
java -XX:+UseParallelGC -cp /tmp/mutinybim-tla2tools-1.7.4.jar tlc2.TLC -workers 1 -metadir /tmp/mutinybim-egress/states -config /tmp/mutinybim-egress/SecurityEgress.cfg /tmp/mutinybim-egress/SecurityEgress.tla
```

| Closed abstract fixture | Explorer states | Explorer labelled edges | TLC generated | TLC distinct | Remaining queue |
| --- | ---: | ---: | ---: | ---: | ---: |
| Counter | 3 | 8 | 9 | 3 | 0 |
| Egress supervisor | 4 | 13 | 14 | 4 | 0 |

TLC reported successful exhaustive completion for both models. Each has one
initial state and one `Next` disjunct per label, including self-loops. On a
separate unbounded counter, the explorer stopped at 50,000 distinct states
and returned an incomplete result. Tests at a smaller cap preserved an
already observed violation and marked outstanding properties unknown.

A fresh install from the final workspace lock linked the package. The focused
Jest command includes both TLC checks, the bare host, civil conformance and
isolation, the repository layer guard and the core MCP tool budget.
All 52 tests in 12 suites passed. The repository package typecheck and the
pack's ESLint check passed. The license check accepted all 38 packages and
all 25 generated reference files were current.

```sh
TLA_JAR=/tmp/mutinybim-tla2tools-1.7.4.jar npm test -- --runInBand packages/bim-pack-security packages/bim-pack-civil/__tests__/c5v-pack.test.ts packages/bim-kernel/__tests__/c5k-proof-pack-isolation.test.ts packages/bim-kernel/src/__tests__/import-layers.test.ts packages/bim-mcp/__tests__/core-tool-budget.test.ts
npm run typecheck
node_modules/.bin/eslint packages/bim-pack-security
node eslint/plugins/mutinybim-oss-boundary-licenses.mjs
npm run docs
npm run docs:check
npm run proof-packs -- d0ce04dbc51962dc09420e692b783103229756a6 HEAD
git diff --check d0ce04dbc51962dc09420e692b783103229756a6
git diff --exit-code d0ce04dbc51962dc09420e692b783103229756a6 -- packages/bim-kernel packages/bim-lint packages/bim-first-party
git ls-files --others --exclude-standard -- packages/bim-kernel packages/bim-lint packages/bim-first-party
git log --oneline d0ce04dbc51962dc09420e692b783103229756a6..HEAD -- packages/bim-kernel packages/bim-lint packages/bim-first-party
```

The three directory checks cover the working tree, untracked files and
individual commits. The existing proof-pack script counts civil changes
only. The security pack has its own public-import and bare-host test.

## Read

The manifest range comes from `packages/bim-kernel/src/packs/version.ts`
and `packages/bim-pack/PACK-CONTRACT.md` at the pin. Package exports, civil's
conformance suite, the proof-pack allowlist, the import-layer guard and the
public catalog, form, read and calc contracts were inspected. A standalone
Node process reported zero installed first-party packs, successful conformance
and scoped installation of `security@0.1.0`.

The pin's TypeScript completeness checks reject globally adding new members
to `BimElement`. The public catalog supports typed entries within the
existing element union. The calc registry returned `false` for
`isCalcUnit("Ah")` and `true` for `isCalcUnit("A")`. Ampere-hours are
explicit in structured calc detail. The public checkout contains no canonical
`studio.building.v1` schema or consumer.

## Design and verification limits

- The inventory is a graph of records and logical references. Native catalog
  renames propagate through these references and deletes protect referenced records.
- Coverage verdicts apply to the supplied samples, cone/range models and
  obstruction boxes. A moving-leaf provider supplies a conservative union.
- Studio validation uses the pack's local geometry profile. Round trips cover
  synthetic data, both Y conventions, inferred height, holes, ids and host
  relationships. External Studio interoperability is unverified.
- The named reference's reported 874 states and 3,941 labelled edges remain
  unverified. The two abstract fixture counts are independent results.
- The focused tests and repository package typecheck ran in Linux. Any
  life-safety application requires licensed review.

## Round 2 on Linux

Round 2 began at the exact local and fork tip
`14df7c9984e17e609ff04465cf90dbeda58979c3` on
`dot/bim-pack-security`. The starting tree was clean. The changes below are
local signed-off commits.

| Ticket | Commit | Change |
| --- | --- | --- |
| SEC-07 | `b0bebad8fd4183b46f736257365c28b9a2757d69` | Authored envelope, geometry, graph faces and generated rectangle |
| SEC-08 | `2e85f8f5782708d0f4d59815c535469fa5936f91` | Exploration coverage, mathematical witness, allocation and restoration |
| SEC-09 | `188794a774226390364a10a984574c80962ed24f` | Eight opt-in lint rules, engineering margins, TR-1 reconciliation |
| SEC-10 | `1add57a399d9fe429e2c8317efd25e04ab6c60f4` | Model geometry and aggregate coverage over rigid poses |
| SEC-07 | `c2dfebbe02e1bc2f5b3b138c1f6792f9747a0b47` | Documented opening kinds, inferred heights, outward swing and wall stubs |
| SEC-09 | `855d96b14130863b27561770581e32115ca7f19d` | Reused lint contexts observe replacement model snapshots |
| SEC-10 | `989e2a2346d9d384bf0e15c3c03a8356874a4231` | Inconsistent opening/host position yields unknown |
| SEC-07 | `49ffd06db40d781ef1d42d880ed649ef6dc9394c` | Pair-only leaf widths, collision-safe geometry IDs and 11 oracle inputs |

### Ran

From the repository root, the focused checks used these commands:

```sh
TLA_JAR=/tmp/mutinybim-tla2tools-1.7.4.jar npm test -- --runInBand packages/bim-pack-security packages/bim-pack-civil/__tests__/c5v-pack.test.ts packages/bim-kernel/__tests__/c5k-proof-pack-isolation.test.ts packages/bim-kernel/src/__tests__/import-layers.test.ts packages/bim-mcp/__tests__/core-tool-budget.test.ts
npm run typecheck
node_modules/.bin/eslint packages/bim-pack-security
node eslint/plugins/mutinybim-oss-boundary-licenses.mjs
npm run docs:check
npm run proof-packs -- 14df7c9984e17e609ff04465cf90dbeda58979c3 HEAD
node --import tsx packages/bim-pack-security/scripts/emit-studio.mjs
sha256sum packages/bim-pack-security/__tests__/fixtures/studio.specimen.json
git diff --check 14df7c9984e17e609ff04465cf90dbeda58979c3
git diff --exit-code 14df7c9984e17e609ff04465cf90dbeda58979c3 -- packages/bim-kernel packages/bim-lint packages/bim-first-party
git ls-files --others --exclude-standard -- packages/bim-kernel packages/bim-lint packages/bim-first-party
git log --oneline 14df7c9984e17e609ff04465cf90dbeda58979c3..HEAD -- packages/bim-kernel packages/bim-lint packages/bim-first-party
```

75 tests passed in 17 suites, including native calc, lint, catalog, form,
read, pack conformance and isolation entry points. TLC 2.19 enumerated the
counter (3 distinct, 9 generated), egress (4 distinct, 14 generated) and
allocation (5 distinct, 14 generated). Their labelled edge counts are 8,
13 and 13. Each has one initial state. The named reference's 874 and 3,941
counts remain unverified. Java used the existing TLA+ tools jar with SHA-256
`936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`.

Before implementation the focused Jest files exposed geometry, state-limit,
TLC, lint, circuit screening and pose-coverage failures. Subsequent red tests
also reproduced stale rule-context results and inconsistent host positions.
The protected-directory working diff, untracked-file list and per-commit
history were empty. All Round 2 changed paths are in this package.

The initial generated Studio checkpoint at `b0bebad` has SHA-256
`b191cb8aa61cedd4651870a8a311dd88694e1e05351252ac2a58176e34971155`.
After applying the supplied contract documentation, the same fictional
rectangle emitted at `c2dfebb` is 1,310 bytes including the trailing LF,
SHA-256 `3e3a834e5bc81ccef868a5fa4856deb0e79f3ca8ea8a62048fd0885c606c83e2`.
The regression compares every byte with the generated fixture.

The requester ran the original checkpoint through the independent consumer.
It classified as authored and had one error. A single door included the
pair-only `leafWidths` field. The corrected generator emits that field only
on pairs. On Linux, the supplied standalone `building/contract.js` (SHA-256
`55ae44a98388eeb9d22969f4c60e05ba08c60649bbefed231baaaefae6d7d66d`)
again reproduced the original error. Its `validateBuilding` accepted all 11
current generated cases with zero errors, and `classifyImported` returned
`authored` on each. The byte-exact stored rectangle passed both calls as well.
Cases covered a rectangle, window, slider, plain opening, symmetric pair,
outward swing, unequal pair, split host, interior crossing, interior wall
stub and a reflected input frame.

The check executed the supplied validator alone in a restricted Node VM with
synthetic JSON. To repeat against an independently supplied standalone
validator, set `STUDIO_CONTRACT` to its absolute path on the verifying machine:

```sh
node --import tsx packages/bim-pack-security/scripts/emit-studio.mjs --cases > /tmp/mutiny-studio-cases.json
node -e 'const fs = require("node:fs"), c = require(process.argv[1]); const cases = JSON.parse(fs.readFileSync(process.argv[2], "utf8")); for (const [name, doc] of Object.entries(cases)) { const result = c.validateBuilding(doc), classification = c.classifyImported(doc); console.log(name, result, classification); if (!result.ok || classification !== "authored") process.exitCode = 1; }' "$STUDIO_CONTRACT" /tmp/mutiny-studio-cases.json
```

### Read

The public catalog, form, calc, lint and geometry contracts at the fork base
informed the implementation. The privately supplied interchange documentation
clarified non-swinging kinds, handedness, and display-height defaults.
The requester's reported 41 errors apply to the earlier Round 1 serializer.

### Design limits

- Licensed review is required for life-safety applications. The formal checks
  apply to the stated observations and modeled states.
- Conductor tables, load conditions and capacity data come from the caller.
  The synthetic values test units and arithmetic. Screening orders the supplied
  candidates by area and checks the stated voltage constraints.
- A coverage pass covers the declared spatial samples and static or discrete
  pose domain. For sampled motion, unexamined poses remain unknown. The read
  returns aggregate minimum fractions and reasons.
- The locally implemented interchange schema is a mirror. External validator
  results are specific to the exact specimen that was tested.
