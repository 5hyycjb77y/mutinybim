/** @jest-environment node */
import { DEFAULT_SETTINGS, GRAPH_OBSERVATIONS_FEATURE, withUpgradePolicy, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { SERVER_FEATURES } from "@permitzip/bim-sync";
import { building, checkScriptOutput, defineScript, measured, runScript, sliceModel, units } from "../src";

const empty = (): ModelState => ({ modelId: "measured-dimensions", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS });

async function run(script: ReturnType<typeof defineScript>, base = empty()) {
  return withUpgradePolicy(() => true, async () => runScript(script, {
    slice: sliceModel(base, script.manifest.reads, [], [...SERVER_FEATURES, GRAPH_OBSERVATIONS_FEATURE]),
    values: {},
    scriptHash: "measured-dimensions-test",
  }));
}

describe("measured dimension kit", () => {
  it("records a synthetic opening measurement, reports drift, and applies once without resizing a sibling", async () => {
    const seed = defineScript({
      kind: "layout",
      reads: { levels: true, kinds: ["wall", "opening"] },
      parameters: {},
      run(ctx) {
        const level = building.level(ctx, { id: "L1", name: "Level 1", elevation: units.mm(0) });
        const wall = building.wall(ctx, { id: "wall-a", level, from: { x: units.mm(0), y: units.mm(0) }, to: { x: units.mm(6000), y: units.mm(0) }, height: units.mm(3000), thickness: units.mm(150) });
        building.door(ctx, { id: "door-a", wall, along: units.mm(2000), width: units.mm(900), height: units.mm(2100) });
        building.door(ctx, { id: "door-b", wall, along: units.mm(4500), width: units.mm(800), height: units.mm(2100) });
        ctx.edit({ type: "create_element_type", typeId: "shared-door", name: "Shared synthetic door", forKinds: ["opening"], classId: "arch.door", values: { "test.preserved": "kept" }, size: { widthMm: 900, heightMm: 2100 } });
        ctx.edit({ type: "set_element_type", elementIds: ["door-a", "door-b"], typeId: "shared-door" });
      },
    });
    const base = empty();
    const seeded = await run(seed, base);
    let existing: ModelState | undefined;
    const seedCheck = withUpgradePolicy(() => true, () => checkScriptOutput(base, seeded, {
      features: [...SERVER_FEATURES, GRAPH_OBSERVATIONS_FEATURE], pictures: false,
      onAfterEdits(model) { existing = model; },
    }));
    expect(seedCheck.ok).toBe(true);
    if (!existing) throw new Error("Existing opening fixture was not built.");
    const seededModel = existing;

    const script = defineScript({
      kind: "layout",
      reads: { kinds: ["wall", "opening", "element_type"] },
      parameters: {},
      run(ctx) {
        const target = ctx.model.get("door-a");
        const sibling = ctx.model.get("door-b");
        if (target.kind !== "opening" || sibling.kind !== "opening") throw new Error("Expected both saved openings.");
        const observation = measured.record(ctx, {
          id: "obs-a", geometry: { kind: "opening_width", elementId: target.id, basis: "rough_opening" }, value: units.mm(1000), sourceValue: 39.37007874015748, sourceUnit: "in", tolerance: units.mm(2),
          method: "tape", measuredAt: "2026-12-12", source: "Synthetic field sheet", measuredBy: "Field measurer", recordedBy: "Drafting agent",
        });
        ctx.report("Before", measured.drift(ctx, observation));
        ctx.report("Apply", measured.apply(ctx, observation, ctx.model.revision));
        ctx.report("Repeated apply", measured.apply(ctx, observation, ctx.model.revision));
        ctx.report("After", measured.drift(ctx, observation));
        ctx.report("Sibling width", sibling.width);
        ctx.report("Sibling type", sibling.typeId);
        const casingObservation = measured.record(ctx, {
          id: "obs-casing", geometry: { kind: "opening_width", elementId: target.id, basis: "casing" }, value: units.mm(1040), tolerance: units.mm(2),
          method: "Tape across casing", measuredAt: "2026-12-12", source: "Synthetic field sheet", measuredBy: "Field measurer", recordedBy: "Drafting agent",
        });
        ctx.report("Casing comparison", measured.drift(ctx, casingObservation));
        ctx.report("Casing apply", measured.apply(ctx, casingObservation, ctx.model.revision));
        ctx.note({ publicNote: "Synthetic test of recording and applying an opening width observation." });
      },
    });
    const output = await run(script, seededModel);
    expect(output.kind).toBe("edits");
    if (output.kind !== "edits") return;
    const reports = output.kind === "edits" ? output.report : undefined;
    expect(reports?.find((entry) => entry.label === "Before")?.value).toMatchObject({ difference: { value: -0.1 } });
    expect(reports?.find((entry) => entry.label === "Apply")?.value).toMatchObject({ status: "applied", before: { value: 0.9 }, after: { value: 1 } });
    expect(reports?.find((entry) => entry.label === "Repeated apply")?.value).toMatchObject({ status: "applied" });
    expect(reports?.find((entry) => entry.label === "After")?.value).toMatchObject({ withinTolerance: true });
    expect(reports?.find((entry) => entry.label === "Sibling width")?.value).toBe(900);
    expect(reports?.find((entry) => entry.label === "Sibling type")?.value).toBe("shared-door");
    expect(reports?.find((entry) => entry.label === "Casing comparison")?.value).toMatchObject({ withinTolerance: null, reason: expect.stringContaining("basis") });
    expect(reports?.find((entry) => entry.label === "Casing apply")?.value).toMatchObject({ status: "refused", reason: expect.stringContaining("basis") });
    let saved: ModelState | undefined;
    const checked = withUpgradePolicy(() => true, () => checkScriptOutput(seededModel, output, {
      features: [...SERVER_FEATURES, GRAPH_OBSERVATIONS_FEATURE], pictures: false,
      onAfterEdits(model) { saved = model; },
    }));
    expect(checked.ok).toBe(true);
    if (!saved) throw new Error("Missing checked opening edits");
    const door = saved.elements["door-a"];
    if (door?.kind !== "opening" || !door.typeId) throw new Error("Measured opening did not receive a type");
    expect(door.width).toBe(1000);
    expect(door.typeId).not.toBe("shared-door");
    expect(saved.elements[door.typeId]).toMatchObject({ values: { "test.preserved": "kept" }, size: { widthMm: 1000, heightMm: 2100 } });
    expect(saved.elements["door-b"]).toMatchObject({ width: 900, typeId: "shared-door" });
    expect(saved.elements["shared-door"]).toMatchObject({ size: { widthMm: 900, heightMm: 2100 } });
    expect(output.batches.flatMap((batch) => batch.commands).filter((step) => step.type === "create_element_type")).toHaveLength(1);
  });

  it("returns a refusal and stages no type when the effective sill leaves no room for the measured height", async () => {
    const script = defineScript({
      kind: "layout",
      reads: { levels: true, kinds: ["wall", "opening", "element_type"] },
      parameters: {},
      run(ctx) {
        const level = building.level(ctx, { id: "L1", name: "Level 1", elevation: units.mm(0) });
        const wall = building.wall(ctx, { id: "wall-a", level, from: { x: units.mm(0), y: units.mm(0) }, to: { x: units.mm(6000), y: units.mm(0) }, height: units.mm(3000), thickness: units.mm(150) });
        const window = building.window(ctx, { id: "window-a", wall, along: units.mm(2000), width: units.mm(900), height: units.mm(600) });
        const observation = measured.record(ctx, {
          id: "obs-a", geometry: { kind: "opening_height", elementId: window, basis: "rough_opening" }, value: units.mm(2200), tolerance: units.mm(2),
          method: "tape", measuredAt: "2026-12-12", source: "Synthetic field sheet", measuredBy: "Field measurer", recordedBy: "Drafting agent",
        });
        ctx.report("Apply", measured.apply(ctx, observation, ctx.model.revision));
        ctx.note({ publicNote: "Synthetic test of refusing a measured window height that exceeds the available wall height above its sill." });
      },
    });
    const output = await run(script);
    expect(output.kind).toBe("edits");
    if (output.kind !== "edits") return;
    expect(output.report?.[0]?.value).toMatchObject({ status: "refused", reason: expect.stringContaining("above the top") });
    expect(output.batches.flatMap((batch) => batch.commands).some((step) => step.type === "create_element_type")).toBe(false);
  });

  it("uses a shared type's inherited sill and preserves both openings when the measured height cannot fit", async () => {
    const seed = defineScript({
      kind: "layout",
      reads: { levels: true, kinds: ["wall", "opening"] },
      parameters: {},
      run(ctx) {
        const level = building.level(ctx, { id: "L1", name: "Level 1", elevation: units.mm(0) });
        const wall = building.wall(ctx, { id: "wall-a", level, from: { x: units.mm(0), y: units.mm(0) }, to: { x: units.mm(6000), y: units.mm(0) }, height: units.mm(3000), thickness: units.mm(150) });
        building.window(ctx, { id: "window-a", wall, along: units.mm(1500), width: units.mm(900), height: units.mm(600) });
        building.window(ctx, { id: "window-b", wall, along: units.mm(4000), width: units.mm(900), height: units.mm(600) });
        ctx.edit({ type: "create_element_type", typeId: "shared-window", name: "High sill window", forKinds: ["opening"], classId: "arch.window", values: { "opening.sill_mm": 1800 }, size: { widthMm: 900, heightMm: 600 } });
        ctx.edit({ type: "set_element_type", elementIds: ["window-a", "window-b"], typeId: "shared-window" });
      },
    });
    const seeded = await run(seed);
    let seededModel: ModelState | undefined;
    const seedCheck = withUpgradePolicy(() => true, () => checkScriptOutput(empty(), seeded, {
      features: [...SERVER_FEATURES, GRAPH_OBSERVATIONS_FEATURE], pictures: false,
      onAfterEdits(model) { seededModel = model; },
    }));
    expect(seedCheck.ok).toBe(true);
    if (!seededModel) throw new Error("Shared high sill window fixture was not built.");

    const applyScript = defineScript({
      kind: "layout",
      reads: { kinds: ["wall", "opening", "element_type"] },
      parameters: {},
      run(ctx) {
        const window = ctx.model.get("window-a");
        if (window.kind !== "opening") throw new Error("Expected the measured window.");
        const observation = measured.record(ctx, {
          id: "obs-high-sill", geometry: { kind: "opening_height", elementId: window.id, basis: "rough_opening" },
          value: units.mm(1300), tolerance: units.mm(5), method: "tape", measuredAt: "2026-12-12",
          source: "Synthetic field sheet", measuredBy: "Field measurer", recordedBy: "Drafting agent",
        });
        ctx.report("Apply", measured.apply(ctx, observation, ctx.model.revision));
        ctx.note({ publicNote: "Synthetic inherited sill fit refusal." });
      },
    });
    const sharedWindows = seededModel;
    const output = await run(applyScript, sharedWindows);
    expect(output.kind).toBe("edits");
    if (output.kind !== "edits") return;
    expect(output.report?.[0]?.value).toMatchObject({ status: "refused", reason: expect.stringContaining("above the top") });
    expect(output.batches.flatMap((batch) => batch.commands).some((step) => step.type === "create_element_type")).toBe(false);

    let after: ModelState | undefined;
    const saved = withUpgradePolicy(() => true, () => checkScriptOutput(sharedWindows, output, {
      features: [...SERVER_FEATURES, GRAPH_OBSERVATIONS_FEATURE], pictures: false,
      onAfterEdits(model) { after = model; },
    }));
    expect(saved.ok).toBe(true);
    if (!after) throw new Error("The refused edit did not preserve its observation output.");
    expect(after.elements["window-a"]).toMatchObject({ kind: "opening", height: 600, typeId: "shared-window" });
    expect(after.elements["window-b"]).toMatchObject({ kind: "opening", height: 600, typeId: "shared-window" });
    expect(after.elements["shared-window"]).toMatchObject({ kind: "element_type", size: { heightMm: 600 }, values: { "opening.sill_mm": 1800 } });
  });

  it("refuses to apply after the observation's captured model revision is stale", async () => {
    const base = empty();
    const record = defineScript({
      kind: "layout", reads: { levels: true, kinds: ["wall", "opening"] }, parameters: {},
      run(ctx) {
        const level = building.level(ctx, { id: "L1", name: "Level 1", elevation: units.mm(0) });
        const wall = building.wall(ctx, { id: "wall-a", level, from: { x: units.mm(0), y: units.mm(0) }, to: { x: units.mm(6000), y: units.mm(0) }, height: units.mm(3000), thickness: units.mm(150) });
        const opening = building.door(ctx, { id: "door-a", wall, along: units.mm(2000), width: units.mm(900), height: units.mm(2100) });
        measured.record(ctx, {
          id: "obs-a", geometry: { kind: "opening_width", elementId: opening, basis: "rough_opening" }, value: units.mm(1000), tolerance: units.mm(2),
          method: "tape", measuredAt: "2026-12-12", source: "Synthetic field sheet", measuredBy: "Field measurer", recordedBy: "Drafting agent",
        });
        ctx.note({ publicNote: "Synthetic stale revision test fixture." });
      },
    });
    const output = await run(record, base);
    let saved: ModelState | undefined;
    const checked = withUpgradePolicy(() => true, () => checkScriptOutput(base, output, {
      features: [...SERVER_FEATURES, GRAPH_OBSERVATIONS_FEATURE], pictures: false,
      onAfterEdits(model) { saved = model; },
    }));
    expect(checked.ok).toBe(true);
    if (!saved) throw new Error("Measured observation fixture was not built.");

    const partial = defineScript({
      kind: "layout", reads: { kinds: ["opening", "element_type", "observation"] }, parameters: {},
      run(ctx) {
        ctx.report("Apply without host", measured.apply(ctx, "obs-a", ctx.model.revision));
        ctx.note({ publicNote: "Synthetic partial-slice host refusal test." });
      },
    });
    const partialOutput = await run(partial, saved);
    expect(partialOutput.kind).toBe("edits");
    if (partialOutput.kind !== "edits") return;
    expect(partialOutput.report?.[0]?.value).toMatchObject({ status: "refused", reason: expect.stringContaining("host wall-a") });

    const stale = { ...saved, revision: (Number(saved.revision) + 2) as Revision };
    const apply = defineScript({
      kind: "layout", reads: { kinds: ["wall", "opening", "element_type", "observation"] }, parameters: {},
      run(ctx) {
        ctx.report("Apply", measured.apply(ctx, "obs-a", ctx.model.revision - 1));
        ctx.report("Reviewed apply", measured.apply(ctx, "obs-a", ctx.model.revision));
        ctx.note({ publicNote: "Synthetic stale revision refusal test." });
      },
    });
    const refused = await run(apply, stale);
    expect(refused.kind).toBe("edits");
    if (refused.kind !== "edits") return;
    expect(refused.report?.[0]?.value).toMatchObject({ status: "refused", reason: expect.stringContaining("revision changed") });
    expect(refused.report?.[1]?.value).toMatchObject({ status: "applied" });
  });
});
