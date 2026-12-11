// SPDX-License-Identifier: Apache-2.0
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { executeCommand, openingSillMm, openingSillProblem, withUpgradePolicy, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { building, checkScriptOutput, defineScript, runScript, sliceModel, units, type ScriptContext } from "@permitzip/bim-script";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";
import type { TapeObservation } from "../src/tape";

type TargetMode = "opening.width" | "opening.height" | "wall.length" | "space.x" | "space.y" | "space.ceiling" | "ceiling.height";
type Target = { elementId: string; dimension: TargetMode; anchor?: string };
type Row = TapeObservation;
type Result = {
  measurement: string; observedAt: string; beforeMm: number | null; tapedMm: number | null; afterMm: number | null;
  status: "refused" | "superseded" | "unchanged" | "applied" | "would apply"; reason: string;
};
const FEATURES = Object.values(PROTOCOL_FEATURES) as string[];
const FEATURE_SET = new Set(FEATURES);
const READS = { levels: true, kinds: ["opening", "wall", "element_type", "space", "ceiling"] };
const GARAGE_OPENING = "door-002a22dcd0377ff4"; // Same authored handle used by the Tape tab.
const DIRECT_OPENINGS: Readonly<Record<string, TargetMode>> = {
  "bookcase.opening-width": "opening.width", "bookcase.opening-height": "opening.height",
  "garage.opening-width": "opening.width", "garage.opening-height": "opening.height",
};
const TARGETS: readonly TargetMode[] = ["opening.width", "opening.height", "wall.length", "space.x", "space.y", "space.ceiling", "ceiling.height"];
const object = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const positive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
const typedMm = (n: number) => units.in_(units.mm(n), "mm");
const rounded = (n: number) => Math.round(n * 10) / 10;  // Native opening types round to 0.1 mm.
const same = (a: number, b: number) => Math.abs(a - b) <= 0.051;
const explain = (err: unknown) => err instanceof Error ? err.message : String(err);

function observation(value: unknown): Row | null {
  if (!object(value) || typeof value.measurementId !== "string" || !value.measurementId.trim()
    || typeof value.observedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(value.observedAt) || !Number.isFinite(Date.parse(value.observedAt))
    || !positive(value.measuredMm) || (value.modelMmAtCapture !== null && !positive(value.modelMmAtCapture))
    || typeof value.modelRevision !== "number" || !Number.isSafeInteger(value.modelRevision) || value.modelRevision < 0) return null;
  return { measurementId: value.measurementId, observedAt: value.observedAt, measuredMm: value.measuredMm, modelMmAtCapture: value.modelMmAtCapture, modelRevision: value.modelRevision };
}

function targetFor(model: ModelState, key: string, bindings: Record<string, unknown>): Target {
  const dimension = Object.hasOwn(DIRECT_OPENINGS, key) ? DIRECT_OPENINGS[key] : undefined;
  if (Object.hasOwn(bindings, key)) {
    const b = bindings[key];
    if (!object(b) || typeof b.elementId !== "string" || !b.elementId || typeof b.dimension !== "string"
      || !TARGETS.some(d => d === b.dimension) || Object.keys(b).some(k => !["elementId", "dimension", "anchor"].includes(k))) {
      throw new Error("The explicit binding must name an element ID and a supported dimension.");
    }
    if (dimension && b.dimension !== dimension) throw new Error("The binding changes what this opening observation measures.");
    if ((b.dimension === "wall.length" && b.anchor !== "start" && b.anchor !== "end")
      || ((b.dimension === "space.x" || b.dimension === "space.y") && b.anchor !== "min" && b.anchor !== "max")) {
      throw new Error("The binding must specify which end or face stays fixed.");
    }
    return { elementId: b.elementId, dimension: b.dimension as TargetMode, ...(typeof b.anchor === "string" ? { anchor: b.anchor } : {}) };
  }
  if (dimension && key.startsWith("garage.")) return { elementId: GARAGE_OPENING, dimension };
  if (dimension) {
    const matches = Object.values(model.elements).filter(el => el.kind === "opening" && el.mark === "LIV");
    if (matches.length !== 1) throw new Error("Expected one native opening marked LIV. Bind the exact opening ID with --map.");
    return { elementId: matches[0]!.id, dimension };
  }
  throw new Error("This span does not identify one model dimension. Use --map only if the taped endpoints match the model dimension.");
}

/** Read a simple explicit room outline, not an auto-traced room, L-shape, or bounding box of multiple rooms. */
function roomExtent(model: ModelState, target: Target) {
  const el = model.elements[target.elementId];
  if (el?.kind !== "space" || el.bounds.kind !== "outline" || el.origin.kind !== "drawn") {
    throw new Error("Room dimensions require a manually drawn Space outline. Do not replace a wall-derived room boundary.");
  }
  const { outline } = el.bounds;
  const xs = [...new Set(outline.map(p => p.x))].sort((a, b) => a - b);
  const ys = [...new Set(outline.map(p => p.y))].sort((a, b) => a - b);
  if (outline.length !== 4 || xs.length !== 2 || ys.length !== 2 || new Set(outline.map(p => p.x + "," + p.y)).size !== 4) {
    throw new Error("The Space is not an axis-aligned rectangle; this tape reading does not identify the edge to move.");
  }
  const axis: "x" | "y" = target.dimension === "space.x" ? "x" : "y";
  const [min, max] = (axis === "x" ? xs : ys) as [number, number];
  return { outline, axis, min, max };
}

function valueAt(model: ModelState, target: Target): number | null {
  const el = model.elements[target.elementId];
  switch (target.dimension) {
    case "opening.width":
    case "opening.height":
      if (el?.kind !== "opening" || model.elements[el.hostId]?.kind !== "wall") throw new Error("The target is not an opening hosted by a native wall.");
      return target.dimension === "opening.width" ? el.width : el.height;
    case "wall.length":
      if (el?.kind !== "wall") throw new Error("Wall length requires a straight native wall measured along its axis.");
      return Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y);
    case "space.x":
    case "space.y": {
      const { min, max } = roomExtent(model, target);
      return max - min;
    }
    case "space.ceiling":
      if (el?.kind !== "space") throw new Error("The target is not a Space with a ceiling-height parameter.");
      return el.ceilingHeightMm ?? null;
    case "ceiling.height":
      if (el?.kind !== "ceiling" || el.form !== "flat" || el.slope !== undefined) {
        throw new Error("A single height cannot set a sloped or non-flat ceiling.");
      }
      return el.heightMm;
  }
}

function emit(ctx: ScriptContext, model: ModelState, target: Target, measuredMm: number) {
  const el = ctx.model.get(target.elementId);
  switch (target.dimension) {
    case "opening.width":
    case "opening.height": {
      if (el.kind !== "opening") throw new Error("The opening was not available in the script read.");
      const host = ctx.model.get(el.hostId);
      if (host.kind !== "wall") throw new Error("The opening does not have a native wall host.");
      if (host.bodyProfile) throw new Error("This wall has a varying top or base. Check the opening against that profile in the editor.");
      const found = el.typeId ? ctx.model.find(el.typeId) : undefined;
      if (el.typeId && found?.kind !== "element_type") throw new Error("The opening's existing type cannot be copied safely.");
      const oldType = found?.kind === "element_type" ? found : undefined;
      if (oldType?.classification?.length) throw new Error("The opening type has classifications that this resize cannot copy. Retype it in the editor.");
      const width = target.dimension === "opening.width" ? rounded(measuredMm) : el.width;
      const height = target.dimension === "opening.height" ? rounded(measuredMm) : el.height;
      // Keep the inherited fields (including sill) when making a type for this occurrence.
      // p5's resize path does not yet reject every implicit sill. Use its shared fit rule here.
      const sill = openingSillMm(el, model.elements);
      const problem = openingSillProblem("opening", sill, height, "its host wall", host.height);
      if (problem) throw new Error(problem);
      const typeId = ctx.id("taped-opening");
      ctx.edit({
        type: "create_element_type", typeId, name: `Taped opening ${width} x ${height} mm`, forKinds: ["opening"],
        ...(oldType?.classId ? { classId: oldType.classId } : {}),
        ...(oldType?.values ? { values: oldType.values } : {}),
        size: { ...oldType?.size, widthMm: typedMm(width), heightMm: typedMm(height) },
      });
      building.setType(ctx, el.id, typeId);
      return;
    }
    case "wall.length": {
      if (el.kind !== "wall") throw new Error("The wall was not available in the script read.");
      const move = target.anchor === "start" ? "end" : "start";
      if (el.endAttachments?.[move]) throw new Error("The moving wall end has an explicit attachment; resolve the join in the editor.");
      const fixed = target.anchor === "start" ? el.start : el.end;
      const tip = el[move];
      const length = Math.hypot(tip.x - fixed.x, tip.y - fixed.y);
      if (!positive(length)) throw new Error("The wall has no measurable axis.");
      // Don't disconnect a join to fit a tape number. The output checker below refuses an edit that moves linked geometry.
      building.moveWallEnd(ctx, el.id, move, {
        x: units.mm(fixed.x + (tip.x - fixed.x) * measuredMm / length),
        y: units.mm(fixed.y + (tip.y - fixed.y) * measuredMm / length),
      });
      return;
    }
    case "space.x":
    case "space.y": {
      const { outline, axis, min, max } = roomExtent(model, target);
      const movable = target.anchor === "min" ? max : min;
      const goal = target.anchor === "min" ? min + measuredMm : max - measuredMm;
      building.editSpace(ctx, el.id, { outline: outline.map(p => {
        const v = { ...p, [axis]: p[axis] === movable ? goal : p[axis] };
        return { x: units.mm(v.x), y: units.mm(v.y) };
      }) });
      return;
    }
    case "space.ceiling":
      building.editSpace(ctx, el.id, { ceilingHeight: units.mm(measuredMm) });
      return;
    case "ceiling.height":
      ctx.edit({ type: "edit_ceiling", ceilingId: el.id, heightMm: typedMm(measuredMm) });
  }
}

async function applyOne(model: ModelState, target: Target, measuredMm: number): Promise<ModelState> {
  const script = defineScript({
    kind: "layout", reads: READS, parameters: {},
    run(ctx) {
      ctx.label("Apply one dated tape observation");
      emit(ctx, model, target, measuredMm);
    },
  });
  const output = await runScript(script, {
    slice: sliceModel(model, script.manifest.reads, [], FEATURES), values: {},
    scriptHash: `chester:apply-tape:${target.elementId}:${target.dimension}:${measuredMm}`,
  });
  if (output.kind !== "edits" || output.batches.length !== 1) throw new Error("The script did not produce one checked edit batch.");
  const batch = output.batches[0]!;
  const allowed = new Set([target.elementId, ...batch.commands.flatMap(command => command.type === "create_element_type" ? [command.typeId] : [])]);
  const check = checkScriptOutput(model, output, {
    features: FEATURES,
    onAfterEdits(preview, touched) {
      const nextValue = valueAt(preview, target);
      if (nextValue === null || !same(nextValue, measuredMm)) throw new Error("The checked edit does not produce the taped dimension.");
      if (touched.some(id => !allowed.has(id))) throw new Error("This edit would also change another element. Check the geometry together in the editor.");
    },
  });
  if (check.kind !== "edits" || !check.ok) {
    throw new Error(check.kind === "edits" ? check.batches.find(b => b.status === "refused")?.message ?? "The edit was refused." : "The edit could not be checked.");
  }
  const applied = withUpgradePolicy(feature => FEATURE_SET.has(feature), () => executeCommand(model, batch));
  if (!applied.ok) throw new Error(applied.error.message);
  return { ...applied.model, revision: (Number(model.revision) + 1) as Revision };
}

const usage = "Usage: node --import tsx apps/chester-designer/scripts/apply-tape.mts observations.json model.json [new-model.json] [--map bindings.json] [--dry-run]";
const { positionals, values } = parseArgs({
  allowPositionals: true, options: { "dry-run": { type: "boolean" }, map: { type: "string" }, help: { type: "boolean" } },
});

async function main() {
  if (values.help) { console.log(usage); return; }
  const dryRun = values["dry-run"] === true;
  const [tapePath, modelPath, outputPath] = positionals;
  if (!tapePath || !modelPath || (!dryRun && !outputPath) || positionals.length > 3
    || (outputPath && [modelPath, tapePath, ...(values.map ? [values.map] : [])].some(f => resolve(f) === resolve(outputPath)))) {
    throw new Error(usage + "\nUse a new output file; inputs are never overwritten.");
  }
  const read = (p: string): unknown => JSON.parse(readFileSync(p, "utf8"));
  const tape = read(tapePath);
  const input = read(modelPath);
  const bindings = values.map ? read(values.map) : {};
  if (!object(bindings)) throw new Error("The bindings file must be an object keyed by measurement ID.");
  if (!object(input) || typeof input.modelId !== "string" || !Number.isSafeInteger(input.revision)
    || !object(input.elements) || !object(input.settings) || !Array.isArray(input.connections)) throw new Error("Expected a native model JSON export.");
  if (!object(tape) || tape.kind !== "519-chester-tape-observations" || tape.version !== 1 || !Array.isArray(tape.observations)) {
    throw new Error("Expected a version 1 Tape tab JSON export.");
  }
  if (tape.modelId !== input.modelId) throw new Error("The tape export belongs to a different model. No edits were run.");

  installFirstPartyAddOns();
  let model = input as unknown as ModelState;
  const parsed = tape.observations.map(observation);
  const latest = new Map<string, { index: number; time: number; conflict: boolean }>();
  for (const [index, row] of parsed.entries()) {
    if (!row) continue;
    const time = Date.parse(row.observedAt);
    const prior = latest.get(row.measurementId);
    if (!prior || time > prior.time) latest.set(row.measurementId, { index, time, conflict: false });
    else if (time === prior.time) {
      const other = parsed[prior.index]!;
      if (row.measuredMm !== other.measuredMm || row.modelMmAtCapture !== other.modelMmAtCapture) prior.conflict = true;
    }
  }

  const results: Result[] = [];
  let count = 0;
  for (const [index, row] of parsed.entries()) {
    const raw = tape.observations[index];
    const result: Result = {
      measurement: row?.measurementId ?? (object(raw) && typeof raw.measurementId === "string" ? raw.measurementId : `row ${index + 1}`),
      observedAt: row?.observedAt ?? "", beforeMm: null, tapedMm: row?.measuredMm ?? null, afterMm: null, status: "refused", reason: "",
    };
    results.push(result);
    if (!row) { result.reason = "Missing or invalid date, millimetres, or model capture."; continue; }
    const current = latest.get(row.measurementId)!;
    if (current.conflict && Date.parse(row.observedAt) === current.time) { result.reason = "Conflicting latest readings at the same timestamp."; continue; }
    if (current.index !== index) { result.status = "superseded"; result.reason = "A newer or identical dated reading supersedes this one."; continue; }
    try {
      const target = targetFor(model, row.measurementId, bindings);
      result.beforeMm = result.afterMm = valueAt(model, target);
      if (result.beforeMm !== null && same(result.beforeMm, row.measuredMm)) { result.status = "unchanged"; result.reason = "Already matches the tape."; continue; }
      if (row.modelMmAtCapture !== null && (result.beforeMm === null || !same(result.beforeMm, row.modelMmAtCapture))) {
        throw new Error("The model dimension changed or the measurement endpoints do not match. Recheck the binding and take a new reading.");
      }
      if (row.modelMmAtCapture === null && !Object.hasOwn(bindings, row.measurementId)) {
        throw new Error("The reading has no captured model dimension. Confirm its exact target with --map.");
      }
      model = await applyOne(model, target, row.measuredMm);
      result.afterMm = valueAt(model, target);
      result.status = dryRun ? "would apply" : "applied";
      count++;
    } catch (err) {
      result.reason = explain(err);
    }
  }

  if (dryRun || count === 0) {
    console.table(results);
    console.log(dryRun ? "Dry run: no file written." : "No model dimension changed; no file written.");
    return;
  }
  writeFileSync(outputPath!, JSON.stringify(model) + "\n", { flag: "wx", mode: 0o600 });
  console.table(results);
  console.log(`Wrote a new model with ${count} checked observation(s). Input files were not changed.`);
}

main().catch(err => { console.error(explain(err)); process.exitCode = 1; });
