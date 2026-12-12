# Working with a real building

This guide requires the measured-dimensions slice from WS1. During the ultra
session, that capability lives on `codex/ultra-measured`. The upstream
`68e60e4f` baseline does not include it. Use a checkout that contains WS1
before running these scripts.

The examples use synthetic dimensions inspired by the 519 Chester field
observations. Do not copy private project files or add an address, location,
owner, or real building model to a fixture.

## Choose the measurement basis

Before taking a reading, decide what the tape will touch and what model
quantity it can be compared with. Write that datum in the field note.

For an opening width, measure rough jamb to rough jamb before casing and record
the basis as `rough_opening`. A casing-to-casing measurement includes finish
material. It does not compare with the model's rough-opening width. Do not
subtract an assumed casing thickness or apply a finished-face reading as a
rough opening. Record what was actually measured and leave it as **Can't
compare** until the basis matches or the opening is remeasured.

For a wall run, `wall_run` with basis `centerline` compares the distance
between the model wall's named `start` and `end` endpoints. For a room
dimension, name the two boundary faces, the `x` or `y` axis, and the transect
position in millimetres. The room must be bounded by a closed space. For a
level height, name the second level with `referenceDatumId` and use basis
`elevation`. Missing or unresolved datums return a reason instead of a guessed
distance.

## Record a dated reading

Use the local calendar date written in the field record. Keep the original
number and unit, and enter a tolerance that reflects the measurement method.
Name the observer and the person or agent who entered the record separately.
The source can be a field-note identifier, such as `Field note M-1`.
Use a new observation ID for a new tape reading. An existing ID cannot be
recorded twice.

The following script is a synthetic example. Replace `d-103`, the date,
reading, tolerance, method, source, and names with the reviewed project
information. Confirm that the selected element is the opening you measured.

```ts
import { defineScript, measured, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { kinds: ["opening", "wall", "element_type"] },
  parameters: {},
  run(ctx) {
    const openingId = "d-103";
    const opening = ctx.model.get(openingId);
    if (opening.kind !== "opening") {
      throw new Error(`${openingId} is not an opening in this model slice.`);
    }

    const observationId = measured.record(ctx, {
      id: "field-d103-width-2026-12-12",
      geometry: {
        kind: "opening_width",
        elementId: opening.id,
        basis: "rough_opening",
      },
      value: units.in(42),
      sourceValue: 42,
      sourceUnit: "in",
      tolerance: units.in(0.25),
      method: "Tape from rough jamb to rough jamb",
      measuredAt: "2026-12-12",
      source: "Synthetic field note M-1",
      measuredBy: "Field measurer",
      recordedBy: "Drafting agent",
    });

    ctx.report("Current model versus field measurement", measured.drift(ctx, observationId));
    ctx.note({ publicNote: "Recorded a dated rough-opening tape measurement for review." });
  },
});
```

Run the script through the normal script workflow. Check the output, then
inspect the target, date, method, source, tolerance, model value, measured
value, signed difference, and `withinTolerance`. The difference is
**model minus measured**. A 76 in model span against a 56 in tape reading is
`+20 in`, which means the model is longer. A 36 in opening against a 42 in
reading is `-6 in`, which means the model is shorter.

The script report keeps lengths as typed measures and its JSON form expresses
them in metres. For example, `0.914` is 914 mm and `-0.1528` is a model
shortfall of 152.8 mm.

Once the preview matches your field note, approve and save the recording
with `bim_apply_output`. Confirm the observation ID is present before running
the second script. This first save leaves the opening unchanged. Re-run
`measured.drift` after later model edits because it compares against the
current geometry. Out-of-tolerance readings are also reported by the
`measured-drift-exceeds-tolerance` lint rule. A reading inside tolerance is
not proof of survey accuracy or code compliance.

## Apply an opening measurement

WS1 currently applies only opening width and height observations. It creates a
dedicated opening type and assigns it to the selected opening, so other
openings that shared the prior type keep their dimensions. Wall runs, room
dimensions, and level heights can be compared when their datums resolve, but
their apply operation returns a refusal reason.

Only add an apply script after checking the recorded basis and comparison.
Pass the revision from the current script model to bind apply to the reviewed
revision. The apply script also reads the observation record.

```ts
import { defineScript, measured } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { kinds: ["observation", "opening", "wall", "element_type"] },
  parameters: {},
  run(ctx) {
    const observationId = "field-d103-width-2026-12-12";
    ctx.report("Before apply", measured.drift(ctx, observationId));
    const result = measured.apply(ctx, observationId, ctx.model.revision);
    ctx.report("Apply result", result);
    ctx.note({ publicNote: "Applied the reviewed rough-opening measurement to one opening." });
  },
});
```

Run and check this script output. Inspect the current revision, reported
status, before and after values, and any refusal reason. A changed revision or
a width that does not fit its host is refused without staging an opening type
change. Review the proposed change and apply the checked script output through the normal
`bim_apply_output` approval path. Then run drift again and confirm that the
record still contains the original reading and that the current model value
is the expected one. Do not approve if the target, measured basis, or model
state has changed since review.

For an opening height, also confirm the sill and available wall height. The
kernel applies the effective sill and normal host-fit checks. A high sill can
make a measured height impossible even when the number itself is plausible.

## Stop and resolve before editing

- If the target ID is missing from the script's read slice, include the
  opening, wall, and element type in `reads.kinds`, then inspect the target
  again.
- If the observation has `withinTolerance: null` or a `reason`, resolve the named
  geometry or remeasure on the model's supported datum. Do not choose a nearby wall,
  room face, or level as a substitute.
- If `measured.apply` returns `status: "refused"`, read its reason and keep
  the observation. Unsupported geometry can still be compared when its named
  anchors resolve. The current kit does not move wall endpoints or
  edit room and level geometry from those readings.
- If a host-fit check refuses an opening change, keep the measurement. Review
  the wall, sill, overlap, and opening constraints before making a separate
  design decision.

The saved observation preserves the value, tolerance, method, date, source,
observer, recorder, target, and original typed unit. The record remains
separate from the geometry edit and remains available for later comparison.

## Code references

The worked script is `packages/bim-script/examples/measured-dimensions.ts`
on the WS1 branch. The supported record and API are described in
`docs/MEASURED-DIMENSIONS.md` on that same branch. Those files are not present
on the upstream baseline.
