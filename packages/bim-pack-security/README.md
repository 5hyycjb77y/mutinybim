# MutinyBIM security modeling pack

This opt-in Layer 4 package targets the public MutinyBIM pack contract 1.14.0 at
`d0ce04dbc51962dc09420e692b783103229756a6`. Import `SECURITY_PACK` from
`@permitzip/bim-pack-security` and pass it to `PackSet.create([SECURITY_PACK])`
in the host scope that needs it.

All examples use synthetic inputs. Any life-safety application requires licensed
professional review. The named reference's reported 874 states and 3,941
labelled edges are unverified.

Checkpoint commits, reproducible commands and observed results are in
[Linux verification](./VERIFICATION.md).

## Abstract safety fixtures

`exploreStates(machine, limit)` counts distinct primitive states and labelled
transitions. Each enabled event contributes one edge, including self-loops.
The default and maximum limit is 50,000 states. If admitting another state
would exceed the limit, counts cover the explored prefix and a property with
zero observed violations is marked `unknown`. Diagnostics contain counts.
The opt-in pack read `security.abstract_egress` runs the four-mode fixture.

From the repository root, emit the independent TLA+ specifications and run
TLC with a local TLA+ tools jar:

```sh
node --import tsx packages/bim-pack-security/scripts/emit-fixture.mjs counter /tmp/mutinybim-counter
node --import tsx packages/bim-pack-security/scripts/emit-fixture.mjs egress /tmp/mutinybim-egress
java -cp "$TLA_JAR" tlc2.TLC -workers 1 -metadir /tmp/mutinybim-counter/states -config /tmp/mutinybim-counter/SecurityCounter.cfg /tmp/mutinybim-counter/SecurityCounter.tla
java -cp "$TLA_JAR" tlc2.TLC -workers 1 -metadir /tmp/mutinybim-egress/states -config /tmp/mutinybim-egress/SecurityEgress.cfg /tmp/mutinybim-egress/SecurityEgress.tla
```

The counter has 3 states and 8 labelled edges. The egress supervisor has 4
states and 13 labelled edges. With one initial state and one disjunct per
event, TLC's generated-state counts are 9 and 14, respectively. The egress
properties check free egress, confirmed release during motion, rest while
faulted, and the availability and safe result of the fault action in every
reachable mode. The pack read carries `review: "licensed_review_required"`.
These are properties of the abstract observations in the fixture.

## Inventory and schedules

The five typed inventory records use the public catalog-entry hook. Use the host's
`save_catalog_entry` command, optionally inside `batch_edits`. Supply `type`, `id` and `name` for each record. An opening references its zone by
`zoneId`. A panel references its supply by `supplyId`. Each device names its
`openingId`, `panelId` and a logical `point` unique within that panel.
Catalog renames carry references forward. The host refuses to delete a referenced
record. Graph validation also works while an inventory is only partly populated.

At this pin, adding new members of `BimElement` by module augmentation fails
the kernel's exhaustive kind list and its network-index reference test at
compile time. The catalog contract supports these inventory records on the
existing `service_catalog` element kind.

The native form kinds `security.hardware` and `security.terminations` draw from
these references. Their rows update when the host supplies a new model state.
`security.schedules` returns both tables and counts for invalid records,
duplicate ids, missing references, wrong record kinds and conflicting logical
points. Invalid graphs yield empty tables. The same projection is available as
`buildSecuritySchedules(records)` for in-memory fixtures.

## Arithmetic

`security.round_trip_drop` uses two equal one-way lengths and their linear
resistance to compute loop resistance and voltage drop. `security.load_battery`
adds simultaneous currents, integrates separate standby and active periods,
applies the supplied reserve factor and subtracts required charge from the
supplied capacity. Every parameter is explicit. The examples are fictional.

The current calc registry accepts amperes, volts, ohms and percent. Its
registered output-unit list lacks ampere-hours. Battery charge results are
available in the typed `detail.demand_ah`, `required_ah` and `margin_ah`
fields. The calc's unit-bearing summary rows carry the two currents in amperes.

## Sampled static coverage

`coverageSummary(scene, provider?)` checks caller-supplied, equally weighted
3D samples in metres against finite-range cones and opaque axis-aligned solids.
A tangent or endpoint intersection counts as obstructed. A coincident sample
has no viewing direction and is excluded from the covered count.
The result gives the nominal sample fraction and whether the target still holds
after every possible single observer removal.

The optional `MovingLeafSweepProvider.sweptBoundsM()` supplies conservative
occupied boxes in the same frame. The result records whether these boxes were
included. The pack read `security.static_coverage` evaluates supplied static
geometry. Both entry points return aggregate diagnostics. The fraction
describes only the supplied samples.

## Authored Studio geometry

The pure `serializeStudioBuilding(model, { sourceY })` and the scoped
`security.studio_building` read export one level in metres, with +x east and
+y south. A north-positive source receives one Y reflection. The public schema
checks the ten authored interchange fields, unique IDs, a simple enclosing
site, and the level height relationship. The site defaults to a 10 m margin.
Inferred geometry and heights are identified in provenance.

Straight coplanar walls are split at junctions. Coincident portions with
matching dimensions share a segment. Exterior cycles define masses. Bounded
faces define rooms. An authored room must match one entire face. Nested
loops, ambiguous faces, conflicting heights, level mismatches and openings
that overlap or span a junction cause refusal. Optional opening details can
supply unequal leaf widths or an adjacent swing destination. Unknown swings
are exported with a null normal and null open tips.

Generate the fictional rectangle used for the independent consumer check:

```sh
node --import tsx packages/bim-pack-security/scripts/emit-studio.mjs
```

`studioBuildingSchema` is the local contract mirror. External validation is
recorded separately for the exact bytes tested. The supplied independent validator accepted all 11 generated cases and classified each as authored.

## Opening assessments

Save a `security.opening` record with a `safetyModel` to evaluate anonymous
mode observations for free egress, motor release and interlock integrity.
The model declares its initial index, successor indices, observations and
whether it is closed. A state limit or an open model keeps unproved properties
unknown. The scoped `security.diagnostics` read returns each assessment's
logical record, invariant, status, reason and remediation category. Lint
findings also flag invalid inventory references and disagreements between a
panel's supplied `terminationRegister` and the computed TR-1 rows.

`exploreStateCoverage` gives completed sources, pending sources, attempted
transitions and the number of enabled labels observed. The original
`exploreStates` summary remains available. The `allocation` TLA+ fixture
checks mutual exclusion and grant ownership, and the egress specification
checks restoration from the abstract fault mode. `shortestCounterWitness`
accepts only a bounded integer target and positive integer increments.

## Engineering calculations

`security.conductor_screen` and `security.supply_margins` are available through
the pack calc and read hooks. The reads return structured missing-data reasons.
The same operations are available as `screenConductorCandidates` and
`evaluateSupplyMargins`. Their input schemas, units, provenance and worked
fixtures are in `src/engineering.ts` and `__tests__/engineering.test.ts`.

For conductor screening, supply an explicit length in metres and choose
`one_way` or `loop`. Supply steady and total peak inrush currents, source
voltage, both terminal-voltage minimums and any absolute drop limits. Supply
a reviewed table with a source, assumptions, unique candidate identifiers,
cross-sectional areas and resistance per kilometre. Each row reports its loop
resistance, steady and peak terminal voltages, and signed margins. Selection
uses the smallest area that passes both checks. Ampacity and installation
suitability require separate review. All example resistance values are
fictional arithmetic data.

For the supply check, specify continuous and peak capacity, the quantities and
three currents for each load, standby and active hours, reserve factor and
usable battery charge. The model assumes coincident peaks. Its current margins
are in amperes and its charge balance is in ampere-hours inside calc detail.
A `security.supply` record can carry the inputs in `conductorScreen` or
`supplyCheck` for lint review.

## Coverage evaluated from a model

`security.model_coverage` and `assessModelCoverage` use an explicitly named
opening, level and source Y direction. Sample offsets are given in source
millimetres, with Z measured above the level. Each declared observer resolves
to a point-placed component. Each declared obstruction resolves to a component
footprint with a supplied height. The computation uses the authored positions,
level elevations and rotations. A logical opening can carry the same
declaration in `modelScene`.

Moving solids have local metric bounds. A pure `RigidPoseProvider` or a
stored `poseSet` supplies translations in metres and unit quaternions in
the output frame. Results include the minimum nominal and single-loss fractions
across the evaluated poses. A finite domain covers the declared discrete poses.
A sampled domain can establish failure at an evaluated pose and leaves the
intervening motion unknown. Results describe only the supplied spatial samples.
