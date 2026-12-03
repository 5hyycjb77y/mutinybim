# MutinyBIM issue replays · 2026-12-03 UTC

- **ran** Dot Codex Cloud, Debian GNU/Linux 13.7 (trixie), Linux x86_64, Git 2.56.1, Python 3.12.14, Node 22.22.2, npm 10.9.7, Chromium 156.0.8078.79, Playwright 1.57.0, Poppler 25.03.0. Native Compose used Docker Engine 29.9.2 and Compose v2.40.3.
- **ran** The report checkout started at upstream `b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71`. The browser print run used detached `e497d03ca11467a8ddd697f7b5a8e38938c6c908`. Root dependencies used `npm ci --cache /tmp/mutiny-triage-npm-0` and `npm ci --cache /tmp/mutiny-triage-npm-1` respectively. Both lockfiles had SHA-256 `d827549d8b5e1061241191d74f46a9ed6c7d7cc97b2e627ef200c3f79686d2d7`. Dependency resolution and application source were unchanged.
- **read** GitHub's #429 record identifies the detached revision as the PR head and the pinned upstream main revision as the merge commit. [PR #429](https://github.com/permitzip/mutinybim/pull/429)

## #36 · Native Compose owner, Editor → Viewer, reconnect

- **read · baseline** The issue asks for standalone provider sign-in and native per-model roles. The repository documents a disposable native Compose walkthrough and a separate pre-#36 hosted-volume upgrade. [Issue #36](https://github.com/permitzip/mutinybim/issues/36) · [Compose walkthrough](services/bim-authority/NATIVE-SESSIONS.md#compose-install-and-upgrade-walkthrough)
- **ran · pinned main** The documented native-only invocation used an adapter for Cloud's installed Chromium. Docker and Compose were available. The original build stopped in `npm ci` at `SELF_SIGNED_CERT_IN_CHAIN`. A retry mounted the Cloud CA only for the dependency installs and kept TLS verification enabled. It built both images and reached container startup, where the container's `node` user could not read `/app/package.json`. The original Cloud checkout used 0600 for public source files. A clean archive with 0644 file modes reached a healthy native stack. The installed Playwright rejected the drill’s null browser channel, so the adapter omitted that option on the next run. Both application containers used Node 22.23.5 and the database used PostgreSQL 17.12. An earlier attempt stopped at Compose up after the downgrade. The final retry gave Compose up 180 seconds and freed space from the lane’s discarded build outputs after the daemon reported no space left on device. The adapter preserved the role, session and save assertions.

```sh
umask 022
mkdir /workspace/triage-native-src
git archive b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71 | tar -x -C /workspace/triage-native-src
ln -s /workspace/triage-replays/node_modules /workspace/triage-native-src/node_modules
cd /workspace/triage-native-src
bash /workspace/triage-replays/replays/native-compose-cloud.sh /tmp/mutiny-triage-compose-recovered /opt/codex/cua_node/lib/node_modules/playwright/index.mjs /usr/bin/chromium
```

- **ran · pinned main** The demo-issuer run started with three migrations and no models or people. The first owner was designated as manager through the CLI. From a separate browser profile, Jules signed in with the same local issuer. Mara granted Editor through the editor, Jules saved the deck at model revision 2, and Mara received the change. When Mara set Viewer from her browser, Jules stayed on the original socket and the editor displayed **View only on this copy**. The authorization revision was 3 and the model stayed at 2. PostgreSQL and the authority restarted. Both browser sessions reconnected, the Viewer kept the original document and saw the persisted deck, and Add level was disabled. The owner saved a marker at revision 3 and the Viewer received it. [Native demo browser receipt](replays/evidence/native-demo.json)

- **ran · pinned main** The walkthrough exited successfully after repeating the same scenario on Keycloak 26.8.2 with the same authority and editor image IDs. Both issuer runs completed the lost-sign-out-reply retry and the independent owner’s save at revision 4. The authority image was `sha256:3b90194e9ada783dfd90b1d853dba6d2dd69d9629db58de55656b1b32163da09` and the editor image was `sha256:ddf88ff7a3c7a906cbc9c9d5f4ac10ffc0e6b6d10eb2277d40188c0f3f0f7022`. [Keycloak browser receipt](replays/evidence/native-keycloak.json)
- **ran · scope** Each native scenario used two browser profiles that signed in through the same issuer for that scenario. The separate hosted-volume upgrade was outside the run.
- **design · suggested closeout** “The native Compose replay verified first-owner setup, an Editor save, a live downgrade to Viewer, and a read-only reconnect with the original session after restart on both the demo issuer and Keycloak.”

## #66 · IFC duct joins and circuits

- **read · baseline** At `94513ba243fac72359573ee472481c4f33f949da`, the issue reports that an IFC export contained six port-to-port joins and two circuits, and the import dropped them. The historical code was not executed in this run. [Issue #66](https://github.com/permitzip/mutinybim/issues/66)
- **ran · pinned main** Built the shipped examples with the normal CLI, exported real IFC STEP, imported that text through `importIfc`, then used `landImport`. The rooftop-unit export had six `IFCRELCONNECTSPORTS` records. The landed model held four duct segments, two elbows, and twelve reciprocal link endpoints, including both RTU-1 ports. Both LP-1 circuits landed with their five and six members. The kernel accepted a description and 15 A rating edit on each circuit. Both imports had zero drops and zero import notes. [Round-trip receipt](replays/evidence/ifc-roundtrip.json)

```sh
npm run example -- rooftop-unit --out /tmp/mutiny-triage-fixtures
npm run example -- electrical-room --out /tmp/mutiny-triage-fixtures
npm run -s mutiny -- export ifc /tmp/mutiny-triage-fixtures/rooftop-unit.model.json --out /tmp/mutiny-triage-fixtures/rooftop-unit.ifc --json
npm run -s mutiny -- export ifc /tmp/mutiny-triage-fixtures/electrical-room.model.json --out /tmp/mutiny-triage-fixtures/electrical-room.ifc --json
node --import tsx replays/ifc-roundtrip.ts /tmp/mutiny-triage-fixtures
```

- **ran · scope** This is MutinyBIM-to-MutinyBIM for two shipped examples. The rooftop export reported the modeled unit body was written as a box because the CLI had no geometry engine loaded. This measurement concerned connectivity and circuit edits.
- **design · suggested closeout** “Replayed the two reported IFC round trips on pinned main. All six duct joins came back reciprocal and both LP-1 circuits landed and accepted edits.”

## #288 · Small hot side carried through the heater

- **read · baseline** The issue's pre-fix fixture reported a cold-inlet one-fixture cap at 4.4 gpm and a hot outlet at 5.7 gpm. The historical report cites upstream `7858559d53142b2cb10481f6a104183a4cc81684` and an early example from #285. The old revisions were outside this run. [Issue #288](https://github.com/permitzip/mutinybim/issues/288)
- **ran · pinned main** The tank case from the shipping regression fixture has three hot fixtures at 1.5 WSFU each and Curve D on both systems. The real `mutiny run` preview used `plumbing.size_system` and `plumbing.sizeSystem` with edition 2021. Both cold inlet segments and the hot outlet reported 4.5 WSFU, **5.7 gpm**, and `hunter_main`. The preview staged four edit steps in memory and the model file's SHA-256 stayed identical. [Proposal receipt](replays/evidence/heater-proposals.json)

```sh
node --import tsx replays/small-hot-side-fixture.ts /tmp/mutiny-triage-fixtures/small-hot-side.model.json
sha256sum /tmp/mutiny-triage-fixtures/small-hot-side.model.json > /tmp/mutiny-triage-fixtures/heater-before.sha
npm run -s mutiny -- run replays/small-hot-side-proposal.ts --model /tmp/mutiny-triage-fixtures/small-hot-side.model.json --json
sha256sum -c /tmp/mutiny-triage-fixtures/heater-before.sha
npm test -- --runInBand packages/bim-pack-plumbing/__tests__/heater-cold-inlet-ceiling.test.ts packages/bim-script/__tests__/ws5-plumbing-mech-kit.test.ts -t 'heater.s cold inlet|combustion vent|collar-less|no flue collar|clearance intrusion|example heater'
```

- **ran · scope** The focused run passed 10 tests across two suites, including the tank case, plate heat exchanger, and ordinary fixture-branch cap. In the CLI tank fixture the cold proposal was ½ in. at 7.88 ft/s under an 8 ft/s limit and the hot proposal was ¾ in. at 3.8 ft/s under a 5 ft/s limit. Diameter equality depends on the model's sizing inputs. This is software evidence for the flow carry-through. The relative merits of the two sizing methods remain an engineering review question.
- **design · suggested closeout** “The small-hot-side software replay now carries 5.7 gpm through both heater sides on Curve D and retains the ordinary fixture-branch cap. Record sizing-method review separately.”

## #287 · Combustion vent clearance

- **read · baseline** The issue shows a no-intake-collar route intruding into a tank's top clearance on `7858559d53142b2cb10481f6a104183a4cc81684`. The shipped example on pinned main attaches the flue to a real collar and lays out the collarless intake separately with `routes.along`. That example alone cannot exercise both helper fallbacks. [Issue #287](https://github.com/permitzip/mutinybim/issues/287) · [Shipped example](packages/bim-script/examples/fuel-gas-hybrid-pressure.ts)
- **ran · pinned main** The actual example passed CLI lint under `coordination` and `issue`. The issue ruleset recorded zero model issues, zero errors, two warnings (title field and condensate neutralizer), and five informational open-end findings. Neither ruleset reported a clearance intrusion. The pinned upstream test group ran 15 specific cases, including the tank's missing intake collar, a test heater with no flue or intake collar, both open ends together, and the straight-overhead termination. The fixtures that check clearances returned zero clearance findings. [Issue-ruleset receipt](replays/evidence/gas-lint.json)

```sh
npm run example -- fuel-gas-hybrid-pressure --out /tmp/mutiny-triage-fixtures
npm run -s mutiny -- check /tmp/mutiny-triage-fixtures/fuel-gas-hybrid-pressure.model.json --ruleset coordination --max 100 --json
npm run -s mutiny -- check /tmp/mutiny-triage-fixtures/fuel-gas-hybrid-pressure.model.json --ruleset issue --max 100 --json
npm test -- --runInBand --verbose packages/bim-script/__tests__/ws5-plumbing-mech-kit.test.ts -t 'plumbing.connectCombustionVent intake start'
```

- **design · scope** This checks the software routing and model lint on the named fixtures. The issue's tight-closet failure policy, designed open-end height and whether additional library types should declare intake connectors remain open design questions.
- **design · suggested closeout** “The example and explicit no-collar intake/exhaust replays pass the software clearance checks. Track tight-space behavior, open-end height and library connector policy separately if needed.”

## #403 · #429 exact-head live SVG and Print PDF

- **read · baseline** #403 describes separate table graphics paths. The exact #429 head is `e497d03ca11467a8ddd697f7b5a8e38938c6c908` and the merge commit is `b71f23e1eaba7897a0689a07fee9c3b2c3cb6c71`. The coordinating lane supplied a separate merge-commit result of more than 80 text anchors and 50 vectors at revision 1177. Those counts belong to its merge-commit run. [Issue #403](https://github.com/permitzip/mutinybim/issues/403) · [PR #429](https://github.com/permitzip/mutinybim/pull/429)
- **ran · exact PR head** Started the documented Showcase demo. The harness used the in-process server's normal sync commands to put one legacy v1 schedule (no `graphics` field) on M-101 beside its existing styled keynote. Chromium opened M-101, captured the live SVG, and downloaded the file through **Sheets → Print PDF → Print PDF**. The print dialog and PDF metadata identified revision **1179**. The PDF was a single 2592 × 1728 pt page from `mutinybim-browser` with selectable text and zero raster images. [Live SVG](replays/evidence/m101-live.svg) · [Print PDF](replays/evidence/m101-print.pdf)

```sh
cd /workspace/triage-pr429
BIM_DEV_PORT=3000 npm run demo
# In a second shell in the same checkout, also using Node 22.
node --import tsx /workspace/triage-replays/replays/print-pr429.mjs /tmp/mutiny-triage-print /opt/codex/cua_node/lib/node_modules/playwright/index.mjs /usr/bin/chromium
node /workspace/triage-replays/replays/print-pdf-text.mjs /tmp/mutiny-triage-print
pdftocairo -svg /tmp/mutiny-triage-print/m101-print.pdf /tmp/mutiny-triage-print/m101-cairo.svg
pdfinfo /tmp/mutiny-triage-print/m101-print.pdf
pdfimages -list /tmp/mutiny-triage-print/m101-print.pdf
python3 /workspace/triage-replays/replays/compare-print.py /tmp/mutiny-triage-print
```

- **ran · scope** Matched 14 keynote text anchors and 18 vectors (five fills, nine rules, four boxes), plus five legacy schedule text anchors, three rules and the outer border. Vector coordinates and stroke widths matched within 0.01 mm and grayscale within 0.005 on a 0–1 scale. The largest keynote text X/Y deltas were 0.0039/0.0046 mm. The largest legacy text X/Y deltas were 0.3552/0.0040 mm. The X difference was the centered title's PDF text item midpoint. PDF.js width estimates inform this comparison. It makes no claim of pixel- or glyph-level equality. [Measured comparison](replays/evidence/pr429-comparison.json)
- **design · suggested closeout** “Verified the M-101 styled keynote and a legacy v1 schedule in live editor SVG and the actual vector Print PDF on the exact #429 head. Text and rule geometry matched within the measured bounds, with a 0.355 mm legacy centered-title X difference.”

## What this replay did not check

- **read · scope** No historical checkout replays, hosted-volume upgrade, third-party IFC exporters, physical plumbing or combustion design review, PDF issuance, other table families, other browsers, theme sweeps or full repository suites were part of this run.
