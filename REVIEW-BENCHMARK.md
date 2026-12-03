# Station 9 fast benchmark review

**Verdict.** The documented command returned **8 PASS, 2 XFAIL, 2 TODO, exit 0** on the pinned fork. The two XFAILs detect a real aggregate accounting error. The eight passes support a regression smoke test. They provide much narrower evidence for the README's claim that a fabricated output cannot pass. One size check, for example, still printed **5 of 5** after four answer rows were removed. The first invocation after a clean install took **4.775 s wall-clock** in this container.

| Revision | Full Git object name |
|---|---|
| Tested fork commit, parent of the review changes | `b6c477fa30260e66a327b6b0ef85a97a2e37c97b` |
| Requested upstream main snapshot | `43d4e9113112a7a07e3f3240b96ffe8e5db1281e` |
| Upstream main advertised during this review | `3af2dc1263a2135d3e91da7a824977acea1be7e8` |

The requested upstream snapshot is an ancestor of the fork pin, two commits behind. Their tree diff contains seven additions, all under `benchmarks/station-9/`. Paths below in backticks without a directory refer to files in that folder. **Ran** denotes a local execution, **read** a source or artifact inspection, and **design** an interpretation or proposed change.

## 1. The process takes longer than the runner timer measures

**Low · ran/read · `README.md:10`, `README.md:16`, `run.mts:17`, `run.mts:56`, `run.mts:258`.** Used Linux, Node 22.23.5 and npm 10.9.11. Installed with `npm ci` at the clean review root (exit 0). The first two invocations used the README command verbatim, with a parent process measuring monotonic time from spawn through exit. Root suites started after both measurements. A separate checkout recovery was still active during these two invocations.

| Invocation | Process wall time | Runner total | Engine | Exit |
|---|---:|---:|---:|---:|
| First after install | 4.775 s | 244 ms | 138 ms | 0 |
| Immediate repeat | 4.653 s | 221 ms | 122 ms | 0 |
| After root suites and checkout work finished | 4.183 s | 645 ms | 126 ms | 0 |
| Immediate repeat after suites | 2.700 s | 189 ms | 110 ms | 0 |

The runner starts its timer after module loading and reading the answer key. Across all four observed invocations the shortest wall time was 2.700 s. The claimed approximately 1.3 s was not reproduced here. These measurements describe this container only.

## 2. Every active predicate can signal failure, but several accept incomplete evidence

**Medium · ran/read · `README.md:5`, `README.md:50`, `run.mts:118`, `run.mts:145`, `run.mts:237`.** The matrix gives every default fast result. For the eight passing predicates, the independent external-output probe creates a tiny, invented model, matching answer manifest, and invented result in a temporary directory. It changes one input at a time, runs the pinned CLI and requires *all twelve* result rows with only the target outcome changed. Exit 3 would fail the probe. The two XFAIL controls were also exercised separately against the actual pinned export and unmodified engine. Each new process starts from the original inputs. No real opening identifiers are needed to reproduce the synthetic tests.

| Check | Pin | Contradiction or control | Observed target and process exit |
|---|---|---|---|
| `export.integrity` | PASS | Replace the expected compressed SHA with zeros, bytes intact. Also repeated on the actual export. | FAIL, 1 |
| `cross.spaces` | PASS | Replace one returned fixture space ID with an absent ID, preserve counts. A second probe supplied an extra kind. | FAIL, 1 in each |
| `cross.floors` | PASS | Remove the only floor from a second synthetic space. | FAIL, 1 |
| `cross.openings` | PASS | Append one absent subsurface ID alongside a valid one. | FAIL, 1 |
| `cross.issues` | PASS | Append an absent ID to a nonempty issue list. | FAIL, 1 |
| `bay.watertight` | PASS | Set closure flux to 1 m² while retaining the floor, top and true flag. | FAIL, 1 |
| `bay.door-sizes` | PASS | Change one scheduled width from 2,000 to 2,001 mm. | FAIL, 1 |
| `bay.doors-in-envelope` | XFAIL | On the pin, remove only this check's expected-failure flag. Independently correct only the fixture result's counted door set from one to five. | FAIL, 1 on pin. XPASS, 2 on fixture. Companion stays XFAIL. |
| `bay.net-wall-area` | XFAIL | On the pin, remove only this check's expected-failure flag. Independently correct only the fixture's net from 96 to 80 m² for 100 m² gross and five 4 m² doors. | FAIL, 1 on pin. XPASS, 2 on fixture. Companion stays XFAIL. |
| `m7.erv-airflow` | PASS | Change one synthetic schedule answer from 100 to 101 cfm. | FAIL, 1 |
| `m7.erv-leaving-air` | TODO | Temporarily enable with invented inputs on the pinned engine. Outdoor 1 °C, exhaust 21 °C, sensible and latent effectiveness 50%. Compare to 11 °C and then 12 °C. | PASS, 0 then FAIL, 1. Both computed 11.00 °C. |
| `m7.load-table` | TODO | Remove only the planned status. | FAIL, 1, missing implementation. No quantitative assertion to contradict. |

The pin checked 55 boundary records against 55 model spaces, verified references for 148 reported subsurfaces and seven reported issues, and matched the declared 6,417 elements across 23 kinds. The constraints have specific limits.

- `cross.spaces` independently compares space IDs. Engine mode supplies the same locally tallied `kinds` object to both sides. Omitting the external kind table bypasses the kind comparison (`run.mts:70`, `run.mts:118`, `run.mts:158`).
- A fabricated external result with no audit and no kinds still returned exit 0 on the synthetic control. Any extant element ID satisfied the issue predicate, including a space ID. A missing audit becomes an empty list. The opening predicate checks membership of submitted IDs and requires a nonempty list. It does not require coverage of all expected openings or uniqueness (`run.mts:158`, `run.mts:163`, `run.mts:167`, `run.mts:172`).
- A made-up floor category beginning with the accepted prefix passed. Closure uses a supplied flag and scalar, plus floor/top category presence. External mode does not recompute closure from vertices. Size and airflow checks use model versus answer even with `--output` (`run.mts:163`, `run.mts:179`, `run.mts:187`, `run.mts:206`).
- On the real input, reducing the answer's five size rows to one left `bay.door-sizes` at PASS with the literal “5 of 5.” The same edit changed the area target and produced an XPASS there, exit 2. The size predicate lacks an independent distinct-row/cardinality check. The door inclusion predicate hardcodes five and deduplicates IDs. The area predicate derives its expected area from the submitted gross and the answer dimensions. Shifting synthetic gross to 10,000 m² and net to 9,980 m² still yielded area XPASS for a 20 m² scheduled deduction (`run.mts:133`, `run.mts:185`, `run.mts:194`, `run.mts:200`).

**Design.** Require the externally claimed sections, validate category and ID types, and check distinct expected marks and row counts before reporting coverage. Use an independent gross anchor if absolute wall area is a claimed result.

## 3. Collinear host accounting explains both expected failures

**Medium · ran/read · `run.mts:194`, `run.mts:200`, `packages/bim-kernel/src/spaces/analytical-boundaries.ts:753`, `packages/bim-kernel/src/spaces/analytical-boundaries.ts:1568`.** On the pin the engine accounted for **1 of 5** scheduled doors. It reported **171.75 m² net**, compared with **98.92 m² expected** from the unrounded gross (displayed as 189.95 m²) less 91.04 m² of scheduled openings. The approximately 72.83 m² discrepancy is the four omitted nominal areas. The extractor selects one matching host per outline edge and enumerates openings on that host. Face net then subtracts the exported openings. The runner compares analytical boundary output. It does not run the downstream energy export.

The committed `review-collinear.mjs:19` builds an invented rectangle, five collinear hosts and five equal 2 m² doors. It runs the pinned engine twice with the same vertices at the four corners, hosts, openings, dimensions, logic and expected-failure metadata. The second run also includes the intermediate host joins in the room outline. Only the two predicates under study are selected.

| Synthetic outline | Counted | Gross | Net | Expected net | Outcomes and exit |
|---|---:|---:|---:|---:|---|
| Four corners | 1 of 5 | 126 m² | 124 m² | 116 m² | Both XFAIL, 0 |
| Intermediate joins represented | 5 of 5 | 126 m² | 116 m² | 116 m² | Both XPASS, 2 |

This is a representation change in a synthetic input. The independent predicate probes in section 2 show that each check can turn XPASS while the other remains XFAIL. No production fix was applied.

## 4. The export still contains contact-shaped strings and external links

**Medium · ran/read · `model/station9-c44-public.json.gz`, `README.md:75`, `answers.json:7`.** Decompressed and parsed locally in memory. Scanned every occurrence of an object key and every string value recursively, with no raw matches emitted. Counts below distinguish match occurrences, fields and distinct strings where those differ. The five URL occurrences, two conventionally formatted phone candidates, and five narrow lexical matches all occur under the generic schema path `elements.*.values`. The scan also covered the rest of the export. A value can match multiple categories.

| Category | Count-only result | Interpretation |
|---|---|---|
| Absolute or home paths | 4 broad slash-shaped candidates, 0 recognized filesystem roots, drive/UNC, home-relative or file-URI matches | All 4 were embedded. Three began with digits or punctuation and one with slash-space. No local path confirmed. URL spans were removed for the broad pass. |
| Email addresses | 0 | Conventional address pattern. |
| Telephone numbers | 15 candidates across keys/values. 13 were long-digit/identifier-like matches. 2 distinct conventionally formatted numbers matched a local area code. | Two high-confidence phone-shaped strings. Ownership, use and whether either is personal are unverified. |
| Non-tender HTTP(S) URLs | 5 occurrences, 3 distinct URLs on 3 external domains. 0 tender URLs. | Confirmed URL syntax. No links were followed. |
| Possible personal names | 257 complete strings matching a two- or three-word title-case pattern, 10 distinct. A wider embedded-word scan found 1,441 candidate groups in 1,381 fields. | 0 explicit role/name or professional-suffix matches, 0 populated identity fields in the selected field-name scan, 0 identities confirmed. Capitalization includes ordinary project terminology. |
| Security-device terms | 5 narrower lexical occurrences in 5 text values, all in document-related text. Broader single-word vocabulary gave 305 occurrences in 299 fields. | Confirmed textual mentions only. Generic terms overlap ordinary building functions. |
| `station9.d8_*` / `station9.div8_*` | 0 / 0 across all keys and string values | No literal residual namespace matches. |
| Door hardware groups | 0 explicit hardware group/set labels or populated group keys. Broader abbreviations plus numbers matched 56 key/value occurrences, 34 distinct strings. | 0 confirmed group assignments. An abbreviation alone cannot establish a group. |

These are bounded pattern counts. They do not certify anonymity, reconstruct removed records or establish the presence or absence of installed devices. The two formatted numbers and three external domains warrant review of free-text redaction before broader redistribution. Identifiers and object indices are deliberately absent.

## 5. Both model hashes verify from the stored bytes

**Low · ran/read · `model/SHA256SUMS:1`, `tender-SHA256SUMS.txt:1`, `README.md:62`, `README.md:100`.** Direct SHA-256 over the 479,021 stored bytes matched both the first manifest row and the answer key. Hashing the 6,922,036 decompressed bytes matched the second manifest row. That row uses a descriptive filename suffix. Verification used the byte stream directly.

| Representation | SHA-256 |
|---|---|
| Stored gzip | `9036b873ceec86a4e88729e2b371da659c79b02f71c20ce6ef9d3e43ee0d3652` |
| Decompressed JSON | `bbcbb041d144d497e1d5c0cc8293da9f00654cefc4e26012bd86d8bcb28f4558` |

Using Python 3.12.14 and zlib 1.3.2, two independent writes of the same raw bytes with `gzip.GzipFile(fileobj=BytesIO(), filename="", mode="wb", mtime=0, compresslevel=9)` reproduced the original gzip byte-for-byte. The convenience function `gzip.compress(raw, compresslevel=9, mtime=0)` also repeated deterministically but yielded a different SHA-256 (`94ccb406a4ed6f9c0e8f1a35deaf1a8c6f5e6769d7464bd32f762fbbd8c4d1aa`). Level 6 also repeated but differed. A zero timestamp alone is insufficient. The pin supplies seven Station 9 files and no identified export/sanitization producer or candidate-generation chain. Recompression starts from the public JSON and cannot establish how those bytes were produced.

The following byte check runs from the repository root.

```sh
python3 - <<'PYTHON'
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import gzip

folder = Path("benchmarks/station-9/model")
original = (folder / "station9-c44-public.json.gz").read_bytes()
raw = gzip.decompress(original)
expected = [line.split()[0] for line in (folder / "SHA256SUMS").read_text().splitlines()]
assert [sha256(data).hexdigest() for data in (original, raw)] == expected
for _ in range(2):
    out = BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=out, mtime=0, compresslevel=9) as fp:
        fp.write(raw)
    assert out.getvalue() == original
PYTHON
```

The tender manifest has three comment lines, 51 valid and distinct SHA-256 entries and 51 distinct names. **0 of 51 tender files were available**. None of their basenames occur in the pinned Git tree. None were fetched. No tender digest or source-sheet reading was independently verified.

## 6. Complete citation fields include inferred associations and design inputs

**Low · read/ran · `answers.json:44`, `answers.json:55`, `answers.json:95`, `answers.json:106`, `answers.json:119`, `README.md:89`.** All four answer groups have nonempty `source.sheet` and `source.mark` fields. The room annotation and the two mechanical schedule rows each have a locator. The door group includes five plan marks, five schedule-row references and a group-level plan, elevation and specification-page citation. The key labels all four groups “read.” That label encompasses different kinds of evidence.

- The room designation, nominal dimensions and two outdoor airflow values are attributed to printed entries. Associating the plan and schedule mark series is explicitly inferred by relative ordering. The nominal dimensions are schedule transcriptions. The model is tender-stage and no as-built measurement was checked.
- The second airflow answer documents conflicting sheets (950 versus 900 cfm) and selects M7.1. The fast check compares the model field with that chosen transcription. Its agreement cannot adjudicate which sheet governs.
- Kernel model lengths and answer widths/heights are mm. Products divide by 1,000,000 for m². Calculated net is compared in m² with 0.05 m² tolerance. Five nominal squares total 91.036445 m². Closure flux is a vector-area magnitude in m² with a 0.000001 m² benchmark tolerance. The integer airflow comparison uses cfm on both sides (`run.mts:182`, `run.mts:188`, `run.mts:200`, `run.mts:206`, `packages/bim-kernel/src/spaces/analytical-boundaries.ts:662`).
- Leaving-air inputs and result use °C with 0.5 °C tolerance. Relative humidity is in percent, and sensible/latent effectiveness inputs are divided by 100 for fractions. Bare airflow is cfm. The real effectiveness and temperature cells await column-header verification. The exhaust state is assumed. Contrary to the unqualified last sentence of `README.md:52`, the engine's sensible supply temperature depends on exhaust dry-bulb temperature when sensible effectiveness is nonzero. Its formula is outdoor temperature plus effectiveness times the exhaust-to-outdoor temperature difference. The synthetic 11 °C result exercises that formula (`run.mts:94`, `packages/bim-script/src/kit-mechanical.ts:1162`, `packages/bim-script/src/kit-mechanical.ts:1292`, `packages/bim-pack-mechanical/src/calc/psychrometrics/engine.ts:802`).
- The load-table TODO has no answer group with measured values or per-row source marks. Cross-model checks and derived net area have no independent field measurement. Both known-gap issue fields are null, with a related discussion rather than a dedicated tracking issue (`answers.json:171`, `answers.json:187`, `answers.json:224`).

## 7. Exit handling and the CI integration need explicit coverage

**Medium · ran/read/design · `README.md:18`, `README.md:103`, `run.mts:53`, `run.mts:223`, `run.mts:240`, `run.mts:261`, `.github/workflows/ci.yml:33`.** A valid gzip with a mismatched expected digest produces a named FAIL and exit **1**, despite the documented setup exit **3**. A misspelled tier (`--tier fas`) selected zero checks and exited **0**. Planned rows also permit exit 0. Both behaviours matter to a CI gate that consumes only the exit code.

After install, the real entry point with absolute CLI/script paths ran from a different working directory with a minimal environment, German locale, a different timezone, and a preloaded fixed JavaScript wall clock. Linux seccomp rejected IPv4 and IPv6 socket creation for the runner and its children (verified in-process before exec). The full fast suite returned the same twelve outcomes and exit 0. Local IPC remained available to the TypeScript launcher. The documented relative command assumes repository-root execution. Model and answer loading are module-relative. Timings use a monotonic clock. This tests the installed fast path, not all future inputs or package installation offline.

The upstream workflow at the requested SHA already installs Node 22 and the locked root dependencies, grants read-only contents access, and runs on fork PRs. Its Jest job also installs the model-server package, shards in two, limits workers and selects relative performance budgets (`.github/workflows/ci.yml:11`, `.github/workflows/ci.yml:22`, `.github/workflows/ci.yml:104`, `.github/workflows/ci.yml:125`). A fast step fits after an existing root install in a non-matrix job. Use the explicit fast tier, verify the expected check IDs and nonzero execution count, and treat exit 2 as an actionable failure until the recorded expectation is updated. Exit 1 and setup errors must fail the job. The current reporter can publish full failure logs, and the benchmark prints model-specific marks. Reduce CI output to IDs, statuses and aggregate totals before uploading it. Root ESLint and the package TypeScript project both exclude the benchmark directory (`package.json:30`, `package.json:32`, `packages/tsconfig.bim.json:103`). The fast step adds coverage those jobs currently lack. The CI assessment comes from reading the workflow at the pinned upstream revision.

## 8. The data and code licences have explicit scope

**Low · read · `LICENSE-DATA:3`, `LICENSE-DATA:6`, `LICENSE-DATA:10`, `LICENSE-DATA:13`, `LICENSE-DATA:19`, `run.mts:2`, `README.md:92`.** The file names the gzip and answer key under CC BY 4.0, links the licence, gives a pasteable credit to the benchmark contributors, City and design team of record, and links the originating tender. It assigns Apache-2.0 to the runner and other code and excludes the tender documents. A reuser can identify the covered artifacts and give the supplied attribution without guessing which licence covers code. The attribution defers the design-team identification to the tender. The word “Covered” enumerates only two data files, leaving the checksum lists' status less explicit. For reuse of modified data, linking the licence alongside the credit and indicating the modifications would make the provided example clearer. This assessment covers the repository’s licensing documentation. Underlying rights and third-party permissions remain unverified.

## Reproduction and verification

Run the following from the repository root at the stated revision. The two review probes are available on the review branch and use only temporary invented inputs. The first invokes the documented entry point in external-result mode. The second invokes it in engine mode. Both assert observed outcomes and process exit codes.

```sh
node --version
npm ci
node node_modules/tsx/dist/cli.mjs benchmarks/station-9/run.mts
python3 benchmarks/station-9/review-checks.py
node benchmarks/station-9/review-collinear.mjs
(cd services/bim-authority && npm ci)
npm test
npm run lint
npm run typecheck
npm run docs:check
```

| Command | Original exit | Observation |
|---|---:|---|
| Root and model-server `npm ci` | 0 each | Clean pinned installations. No dependency or lockfile changes. |
| Default fast entry point | 0 | 8 PASS, 2 XFAIL, 2 TODO. |
| Synthetic predicate / collinear probes | 0 each | Probe exits describe successful assertions. Child runner exits 0, 1 and 2 as detailed above. |
| `npm run lint` | 0 | ESLint and repository package-licence boundary check passed. |
| `npm run typecheck` | 0 | Package TypeScript project passed. |
| `npm run docs:check` | 0 | 25 generated reference files current. |
| `npm test` | **1** | 1 failed, 21 skipped and 1,121 passed suites (1,143 total). 4 failed, 60 skipped, 1 TODO and 7,623 passed tests (7,688 total). All 9 snapshots passed. Original npm process log records exit 1. |

## 9. The root-suite failure reproduces on upstream

**Low · ran/read · `tools/mutinybench/__tests__/mutinybench-agent-process.test.ts:42`, `:78`, `:86`, `:107`.** Four process-cleanup tests failed while waiting for a fake agent's descendant PID to disappear. In isolation, the following command exited 1 with the same four failures on both the fork pin and a detached upstream baseline with its own root and model-server installs.

```sh
npm test -- --runInBand --runTestsByPath tools/mutinybench/__tests__/mutinybench-agent-process.test.ts
```

On both revisions the identical isolated command exited 0, four tests passed, when its parent was a Linux child subreaper. The parent set `PR_SET_CHILD_SUBREAPER`, forked and executed the command, and waited on adopted descendants. It reaped 11 additional descendants per run. The tests use signal 0 to check PID existence, which includes unreaped zombies. The matched outcomes support a container process-reaping effect. The original root-suite result is retained above.

The default Jest run retains the repository's opt-in performance suites and platform-dependent skips. For example, `scripts/perf/mutinybim/__tests__/c11-zones-clash-perf.test.ts:19` requires an explicit flag. The one Jest TODO is in `packages/bim-kernel/__tests__/pipe-plus-tee.test.ts:64`. Only the failing suite was repeated on upstream. Root gates used their repository scripts without CI sharding or a performance-budget override.

## Scope left unverified

The review covered the public fork pin and the named public upstream baseline in Codex Cloud. The tender bytes, source-column readings, original producer, pre-redaction inputs, source-to-export reconstruction and live hosted CI were unavailable or outside scope. The two planned fast rows were probed as described above. Production leaving-air accuracy and heat-pump capacity or load agreement remain unverified. Neither documented heavy-tier item was executed. No energy simulation, private input, real-device inventory, real-opening mapping, ownership lookup or as-built verification was performed.
