# Measured dimensions: keep the tape and the model side by side

**Design proposal.** Let someone pin “56 in, corner to casing, taped 11 Dec” to a particular span. Show it next to the current model reading. Offer a reviewed edit when the span determines exactly what to change. The original tape reading stays intact either way.

This grows out of the 519 Chester follow-up (BC-14 and AC-12, as identified in the brief). The numbers below are synthetic. The full issue-log entries were not visible in the fork checkout or issue search. Source references are pinned to upstream `68e60e4f` except the explicitly draft Moves reference.

## 1. Capture the observation and its datum

Keep one versioned, model-scoped observation record per reading. This is a proposed new record and API, not a field the current kernel accepts.

| Field | What to store |
| --- | --- |
| Identity | Stable `observationId`, model ID and revision when anchored. If a reading is corrected, add a new record with `supersedes`; keep the original. |
| Reading | Typed length plus the original input and unit (e.g. `56 in`, canonical 1,422.4 mm); measurement method, local measurement date, optional known resolution and optional evidence reference. Preserve a date-only reading without inventing a time or a time zone. |
| Target | Element ID(s), the two named endpoints or datums, measurement axis, and the basis being compared (finished face, rough opening, centerline, or elevation relative to a named datum). Keep a binding fingerprint for the anchor roles and a version/revision stamp for the geometry used by each comparison. |
| People | Who took the measurement, when known, and who recorded it. If an agent transcribed it, keep that attribution separate from the observer and from whoever approves the model edit. |
| Review | Optional supersession reason. Receipts separately record outcome, expected model revision, proposed edit, and committed revision if applied. No geometry copies or personal contact details in the observation row. Keep private evidence references out of public exports. |

Pinning places an evidence annotation in the view; it neither locks an element nor turns the reading into a driving dimension. The existing drawing dimension already follows named anchors at draw time, including start/end and opening edge names ([annotations.ts:51–92](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/annotation/annotations.ts#L51-L92)). Reuse compatible anchor resolution; add an explicit semantic attachment where those generic anchors cannot identify a finished face. The underlay's paper-space measurements are useful prior art for evidence kept separate from geometry, not a place to store field tape ([spaces/types.ts:211–225](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/spaces/types.ts#L211-L225)).

## 2. Resolve the comparison before suggesting an edit

| Attach to | Compare in V1 | Edit policy |
| --- | --- | --- |
| Wall run | Span between two named wall endpoints or compatible face datums, along the recorded axis. The kernel already computes endpoint length ([model.ts:158–165](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/model.ts#L158-L165)). | For an unambiguous straight run, hold the named fixed end and preview moving the other. Existing `building.moveWallEnd` can carry joined ends; show those effects. Never disjoin automatically ([kit-building.ts:1333–1342](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-script/src/kit-building.ts#L1333-L1342)). |
| Hosted opening | Width/height on the same opening basis, or a wall-relative station between named features. A casing span is not automatically a rough width. The opening stores host, offset, width and height ([types.ts:284–297](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/types.ts#L284-L297)). | First writable case: width/height. Create a dedicated type and use `building.setType` on that occurrence so other doors sharing the type stay put. Let the kernel refuse host fit or overlap; do not infer an edit from a casing span ([kit-building.ts:1493–1503](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-script/src/kit-building.ts#L1493-L1503)). |
| Room or space | Distance along a selected transect between two identified boundary faces. A bounded space's outline and boundaries are derived, and can be marked open ([spaces/types.ts:32–61](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/spaces/types.ts#L32-L61)). | Compare first. For a bounded room, propose changing a specific named wall only if the target is unambiguous; never overwrite the derived outline to match the tape. |
| Height | Floor to ceiling at a named point, or between two named level datums. A level's elevation is relative to project zero ([types.ts:407–419](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/types.ts#L407-L419)); a space ceiling height is a separate edit field ([kit-building.ts:1636–1652](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-script/src/kit-building.ts#L1636-L1652)). | Do not move a level to fix a ceiling measurement. A level move needs explicit selection of the moving datum and a review of dependent edits ([levels.ts:367–383](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/commands/levels.ts#L367-L383)). Compare-only when a sloping surface has no matched measurement point. |

Resolve both endpoints on the current saved revision, with the same units, axis and datum as the observation. Compute signed drift as `modelledMm − observedMm` before display rounding. For the synthetic span, modelled 76 in minus taped 56 in is **+20 in (508 mm), model longer**. Show date and method, and use a project's explicitly configured coordination tolerance if it has one. Without one, show the delta without labelling it a pass. If the wall is split, a casing datum is unavailable, a bounded room opens, or an axis no longer matches, show **Can't compare** with a reason; never substitute the nearest feature or a zero delta. Normal dimensional display formatting already exists ([annotations.ts:557–584](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/annotation/annotations.ts#L557-L584)).

## 3. Read, preview, check, apply

Propose a scoped read by observation IDs and their target dependencies in the existing script kit. Return the immutable reading, resolved comparison (or refusal), dependency IDs and basis revision. Index by target ID for incremental refresh; do not scan the full model on each edit. A run may report observations without writing. This lives in `@permitzip/bim-script`, with a worked example and no new MCP tool. The existing model slice already names its model, revision and requested elements; extend the scoped load explicitly rather than handing scripts the entire project ([slice.ts:50–70](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-script/src/slice.ts#L50-L70)).

Preview returns before/after and checks the command batch on a copy. It lists coupled geometry, refused or ambiguous entries, and the exact observation IDs selected. Applying runs the same kernel edits after explicit approval at the reviewed revision, as one undo step. If the target, relevant input or model revision changes, preview again; do not rebase the measurement edit silently. Follow the existing exact-reviewed action path: approval input recheck, model/revision match, and server-side `batch_edits.expectedHeadRevision` ([scripts/tools.ts:2449–2486](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-mcp/src/scripts/tools.ts#L2449-L2486); [changeset.ts:137–153](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/changeset.ts#L137-L153)). A refusal or dry run changes nothing.

Use `AuthorRef` and `Attribution` for record acts; use an opaque observation ID in any compatible `ValueBasis.source.ref` on the specific applied parameter, with a field-observation source kind, not `survey`. Keep the full reading in its own record: per-value basis describes origin and maturity, not point geometry or credentials ([authorship/types.ts:17–63](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/authorship/types.ts#L17-L63); [basis/types.ts:24–46](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/basis/types.ts#L24-L46); [types.ts:180–192](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/types.ts#L180-L192)). Carry the chosen observation ID in the apply receipt alongside the normal changeset's actor and authored writes. Run provenance still describes who ran which script, not who held the tape ([changeset.ts:77–91](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-kernel/src/changeset.ts#L77-L91); [provenance.ts:17–40](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-script/src/provenance.ts#L17-L40)).

## 4. What Moves sees

An unapplied reading remains evidence, never obstacle geometry or permission to return **Clear**. If a reading disagrees with a dimension on which the move depends, warn that the answer covers the model as drawn, not the field condition. Once a reviewed edit lands, recompute the move over the resulting geometry. Do not carry an older answer forward. Main's travel-lint gate already covers incremental reevaluation after obstacle and type changes, including unproven reach ([travel-lint-truth.gate.test.ts:192–234](https://github.com/permitzip/mutinybim/blob/68e60e4f51c8918bdae3a6bd4a96de2c40743311/packages/bim-lint/__tests__/travel-lint-truth.gate.test.ts#L192-L234)). The separate [Moves V1 draft #944](https://github.com/permitzip/mutinybim/pull/944) already sketches the receipt boundary: model, revision, move and geometry keys plus unresolved coverage ([moves.ts:26–48](https://github.com/5hyycjb77y/mutinybim/blob/cc0d8c6a8e1b497da36a1105331c1a52ec8ecff6/packages/bim-lint/src/moves.ts#L26-L48)). Keep any field note beside that receipt; do not lower its proof standard.

**First acceptance gate:** Capture the 56 in example and obtain +20 in drift on reopen. Delete or replace an anchor and see a named refusal, not a guessed distance. Retype only one opening from 48 to 52 in, leave its old shared type and other instances untouched, and retain the dated reading after apply and undo. An oversize reading and an apply after a competing revision both save nothing. For a travel-relevant dimension, capture alone leaves the checked geometry unchanged on re-run; a committed geometry edit invalidates the prior receipt.

**Boundary:** Tape readings are coordination evidence. This proposal does not confer survey accuracy, certify installed conditions, sign or seal work, validate code compliance, or make a procurement decision.

## Implementation status

The native slice stores observations as versioned graph records. Each record
contains an observation ID, model ID, capture revision, geometry reference,
positive millimetre value, non-negative millimetre tolerance, method,
date-only measurement date, source description, observer and recorder. When
supplied by the script kit, the record retains the original typed value and
unit alongside the canonical millimetre value. Geometry references can also
name a basis such as rough opening, finished face or centerline. The record
command refuses missing geometry and invalid values. The observation survives
model-file save and reload. A geometry mesh hash is unchanged when an
observation is recorded, since recording evidence does not change the body
geometry.

Wall runs compare their stored length. Opening width and height compare the
current opening. A room dimension needs a bounded space and two named wall
boundary faces. A level height needs an explicit second level datum. If either
reference is absent or no longer resolves, the comparison returns a reason
instead of substituting a bounding-box dimension or adjacent level.

The script kit exposes `measured.record`, `measured.drift` and
`measured.apply`. Drift reports typed length values for the model, measurement,
signed difference and tolerance. The difference is model minus measured.
`measured.apply` currently changes only an opening width or height. It creates
a dedicated opening type and assigns it to the selected opening, then returns
before and after values. The regular opening host-fit and effective sill
checks apply. Other geometry kinds return an explicit refusal reason. The
`measured-drift-exceeds-tolerance` lint rule reports an out-of-tolerance
observation independently.

The Showcase sheet A-107 and the runnable `measured-dimensions` example use
synthetic values. A focused Showcase test confirms the stored reading, drift,
viewport and printed note. **Ran**
`npx jest packages/bim-first-party/__tests__/showcase-demo.test.ts --runInBand -t 'D103 field measurement'`
with 1 passing test. The baseline replay used upstream `68e60e4f` plus the same
test file copied into a temporary source tree. **Ran**, expected red: the
baseline has no `measured-opening-d103` observation. The test file SHA-256 was
`af6e990630976fed863ddc3895a4a7422d88c948909481603205d312e25326f7` for both
copies. Logs are retained under `/tmp/mutiny-ultra-proof/live/`.

**Ran** the full Showcase and generic sheet render paths with 4 suites and 60
tests passing: `showcase-demo.test.ts`, `views-sheets.test.ts`,
`documents.test.ts` and `drawings-regression.test.ts`. A-107 uses the same
100-primitive lower bound as the sparse roof plan because it is a cropped
opening detail with one observation note. The render suite confirms its SVG
is produced and the sheet's viewport content resolves.

**Ran** through the local Streamable HTTP MCP on a fresh synthetic Showcase
server: the served example reference exposed the measured functions,
`bim_check_output` returned `ok`, `bim_run_script` returned a preview,
`bim_apply_output` saved it, and `bim_query_elements` plus a read-only script
read back the opening and observation at matching 1066.8 mm widths. The MCP
exposed 10 core tools. Full response evidence is in
`/tmp/mutiny-ultra-proof/live/measured-http-final.json`.

This first implementation is narrower than the proposal above. It does not
yet store an anchor fingerprint, evidence bytes, a supersession chain, or the
proposal's per-value evidence basis and apply receipt. Wall-run observations
identify the wall but do not choose which endpoint to move. Room and level
observations can compare only when the named face or level datum is supplied.
Apply does not yet move a wall endpoint or edit a room or level.

### Reconciliation design

**Design, not implemented.** The current observation record identifies a
geometry kind and element, but it does not yet identify which endpoint or face
participates in a network constraint. Reconciliation first needs explicit
anchor references and a stable datum. With those in place, define unknown
coordinates for the named endpoints and linearize each measured length around
the current model. Solve weighted least squares with a fixed datum to remove
rigid translation. Use each stated tolerance as its uncertainty scale, then
report the signed residual and its ratio to tolerance for every observation.
Flag observations whose residual remains outside tolerance after the fit. A
robust re-fit can omit a flagged observation for comparison, while retaining
the original observation and showing both fits. Reconciliation should return
a proposed change set for review, never move geometry or rewrite observations
as a side effect of the solve.
