// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, executeCommand, OPENING_SILL_KEY, openingSillMm, withUpgradePolicy, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { building, defineScript, runScript, sliceModel, units } from "@permitzip/bim-script";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";
import { tapeExport } from "../src/tape";

const SCRIPT = fileURLToPath(new URL("./apply-tape.mts", import.meta.url));
const MODEL = "tape-synthetic";
const INCH = 25.4;
const ORIGINAL = 48 * INCH;
const NEW = 52 * INCH;
const features = Object.values(PROTOCOL_FEATURES) as string[];
const at = (x: number, y: number) => ({ x: units.mm(x), y: units.mm(y) });
installFirstPartyAddOns();

// Real script kit walls, door, window, authored Space and ceiling. No hand-shaped model blobs.
const fixture = await (async () => {
  let model: ModelState = { modelId: MODEL, revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const s = defineScript({
    kind: "layout", reads: { levels: true, kinds: ["opening", "wall", "element_type", "space", "ceiling"] },
    parameters: {},
    run(ctx) {
      const level = building.level(ctx, { id: "L1", name: "Level 1", elevation: units.mm(0) });
      const wall = building.wall(ctx, { id: "w-dock", level, from: at(0, 0), to: at(3600, 0), height: units.mm(2600), thickness: units.mm(150) });
      building.door(ctx, { id: "door-tape", wall, along: units.mm(1800), width: units.in(48), height: units.mm(2100), mark: "LIV" });
      building.wall(ctx, { id: "w-free", level, from: at(0, 6000), to: at(2400, 6000), height: units.mm(2600), thickness: units.mm(150) });
      const windowWall = building.wall(ctx, { id: "w-window", level, from: at(0, 8500), to: at(3600, 8500), height: units.mm(2600), thickness: units.mm(150) });
      building.window(ctx, { id: "win-tape", wall: windowWall, along: units.mm(1800), width: units.mm(900), height: units.mm(1000), mark: "W1" });
      building.window(ctx, { id: "win-inherited", wall: windowWall, along: units.mm(3000), width: units.mm(600), height: units.mm(1000), mark: "W2" });
      ctx.edit({ type: "create_element_type", typeId: "high-sill", name: "High sill", forKinds: ["opening"], values: { [OPENING_SILL_KEY]: 1200 } });
      building.setType(ctx, "win-inherited", "high-sill");
      const outline = [at(7000, 0), at(10000, 0), at(10000, 2400), at(7000, 2400)];
      building.editSpace(ctx, building.space(ctx, { id: "room-tape", level, number: "S1", name: "Synthetic room", outline }), { ceilingHeight: units.mm(2300) });
      building.ceiling(ctx, { id: "ceiling-tape", level, outline, height: units.mm(2300) });
    },
  });
  const out = await runScript(s, { slice: sliceModel(model, s.manifest.reads, [], features), values: {}, scriptHash: "fixture:tape" });
  assert.equal(out.kind, "edits");
  for (const batch of out.batches) {
    const applied = withUpgradePolicy(f => features.includes(f), () => executeCommand(model, batch));
    assert.equal(applied.ok, true, applied.ok ? undefined : applied.error.message);
    if (applied.ok) model = applied.model;
  }
  return model;
})();

const row = (measurementId = "bookcase.opening-width", measuredMm = NEW, modelMmAtCapture: number | null = ORIGINAL, observedAt = "2026-12-11T12:00:00Z") => ({
  measurementId, measuredMm, modelMmAtCapture, observedAt, modelRevision: 0,
});
type Obs = ReturnType<typeof row>;
function run(t: TestContext, observations: Obs[], { design = false, dry = false, modelId = MODEL, map, preexistingOutput = false }: {
  design?: boolean; dry?: boolean; modelId?: string; map?: Record<string, unknown>; preexistingOutput?: boolean;
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), "tape-fixture-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const model = join(dir, "model.json"), tape = join(dir, "observations.json"), output = join(dir, "new.json");
  const before = JSON.stringify(fixture);
  writeFileSync(model, before);
  writeFileSync(tape, JSON.stringify(tapeExport(modelId, observations)));
  if (preexistingOutput) writeFileSync(output, "untouched");
  const args = ["--import", "tsx", SCRIPT, tape, model, output, ...(dry ? ["--dry-run"] : [])];
  if (design) args.push("--design");
  if (map) { const p = join(dir, "bindings.json"); writeFileSync(p, JSON.stringify(map)); args.push("--map", p); }
  const replay = spawnSync(process.execPath, args, { encoding: "utf8", timeout: 45000 });
  assert.ifError(replay.error);
  assert.equal(readFileSync(model, "utf8"), before, "input model stays byte-identical");
  return { ...replay, output, saved: () => JSON.parse(readFileSync(output, "utf8")) as ModelState };
}

test("48 to 52 inches retypes the opening, retaining its host, offset and height", t => {
  const replay = run(t, [row()]);
  assert.equal(replay.status, 0, replay.stderr);
  assert.match(replay.stdout, /1219\.2.*1320\.8.*1320\.8.*applied/);
  const saved = replay.saved();
  const source = fixture.elements["door-tape"], next = saved.elements["door-tape"];
  assert.ok(source?.kind === "opening" && next?.kind === "opening");
  assert.ok(Math.abs(next.width - NEW) < 1e-6);
  assert.equal(next.height, source.height);
  assert.equal(next.hostId, source.hostId);
  assert.equal(next.offset, source.offset);
  assert.equal(next.mark, source.mark);
  assert.ok(next.typeId && saved.elements[next.typeId]?.kind === "element_type");
  assert.equal(saved.revision, 1);
  assert.equal(fixture.elements[source.hostId]?.kind, "wall");
  assert.deepEqual(saved.elements[source.hostId], fixture.elements[source.hostId]);
});

test("a too-wide entry gets a refusal and leaves no partial file or type", t => {
  const replay = run(t, [row("bookcase.opening-width", 3700)]);
  assert.equal(replay.status, 0, replay.stderr);
  assert.match(replay.stdout, /wouldn.t fit on its wall/i);
  assert.equal(existsSync(replay.output), false);
});

test("a new window head cannot pass above its host with a default or inherited sill", t => {
  const replay = run(t, [row("window.height", 1900, 1000), row("inherited.height", 1550, 1000)], {
    map: {
      "window.height": { elementId: "win-tape", dimension: "opening.height" },
      "inherited.height": { elementId: "win-inherited", dimension: "opening.height" },
    },
  });
  assert.equal(replay.status, 0, replay.stderr);
  const win = fixture.elements["win-tape"], inherited = fixture.elements["win-inherited"];
  assert.ok(win?.kind === "opening" && inherited?.kind === "opening");
  assert.equal(openingSillMm(win, fixture.elements), 900);
  assert.equal(openingSillMm(inherited, fixture.elements), 1200);
  assert.equal(replay.stdout.match(/above the top of its host wall/g)?.length, 2);
  assert.equal(existsSync(replay.output), false);
});

test("successful retype preserves inherited sill and the original shared type", t => {
  const replay = run(t, [row("inherited.width", 650, 600)], {
    map: { "inherited.width": { elementId: "win-inherited", dimension: "opening.width" } },
  });
  assert.equal(replay.status, 0, replay.stderr);
  const saved = replay.saved();
  const next = saved.elements["win-inherited"];
  assert.ok(next?.kind === "opening");
  assert.equal(next.width, 650);
  assert.equal(openingSillMm(next, saved.elements), 1200);
  assert.deepEqual(saved.elements["high-sill"], fixture.elements["high-sill"]);
});

test("dry run checks and previews the exact same edit without creating a file", t => {
  const replay = run(t, [row()], { dry: true });
  assert.equal(replay.status, 0, replay.stderr);
  assert.match(replay.stdout, /1219\.2.*1320\.8.*1320\.8.*would apply/);
  assert.match(replay.stdout, /Dry run: no file written/);
  assert.equal(existsSync(replay.output), false);
});

test("explicit bindings update one unjoined wall, one drawn rectangular Space and one flat ceiling", t => {
  const replay = run(t, [row("wall.span", 2700, 2400), row("room.width", 3250, 3000), row("room.ceiling", 2600, 2300), row("ceiling", 2450, 2300)], {
    map: {
      "wall.span": { elementId: "w-free-1", dimension: "wall.length", anchor: "start" },
      "room.width": { elementId: "room-tape", dimension: "space.x", anchor: "min" },
      "room.ceiling": { elementId: "room-tape", dimension: "space.ceiling" },
      ceiling: { elementId: "ceiling-tape", dimension: "ceiling.height" },
    },
  });
  assert.equal(replay.status, 0, replay.stderr);
  assert.match(replay.stdout, /4 checked observation/);
  const saved = replay.saved();
  const wall = saved.elements["w-free-1"];
  const room = saved.elements["room-tape"];
  const ceiling = saved.elements["ceiling-tape"];
  assert.ok(wall?.kind === "wall" && room?.kind === "space" && ceiling?.kind === "ceiling");
  assert.deepEqual(wall.start, { x: 0, y: 6000 });
  assert.deepEqual(wall.end, { x: 2700, y: 6000 });
  assert.ok(room.bounds.kind === "outline");
  assert.equal(Math.max(...room.bounds.outline.map(p => p.x)), 10250);
  assert.equal(room.ceilingHeightMm, 2600);
  assert.equal(ceiling.heightMm, 2450);
});

test("superseded, unbound and drifted records stay visible; refused row does not poison valid row", t => {
  const replay = run(t, [
    row("bookcase.opening-width", 99, ORIGINAL, "2026-12-10T12:00:00Z"),
    row("kitchen.sink-wall", 2500, 2450),
    row("bookcase.opening-height", 2200, 2000),
    row(),
  ]);
  assert.equal(replay.status, 0, replay.stderr);
  assert.match(replay.stdout, /superseded/);
  assert.match(replay.stdout, /does not identify one model dimension/);
  assert.match(replay.stdout, /model dimension changed/);
  assert.match(replay.stdout, /1 checked observation/);
  assert.equal(replay.saved().revision, 1);
});

test("mismatched model refuses before preview and existing destination is never overwritten", t => {
  const mismatch = run(t, [row()], { modelId: "another-model" });
  assert.equal(mismatch.status, 1);
  assert.match(mismatch.stderr, /different model/);
  assert.equal(existsSync(mismatch.output), false);
  const overwrite = run(t, [row()], { preexistingOutput: true });
  assert.equal(overwrite.status, 1);
  assert.match(overwrite.stderr, /EEXIST/);
  assert.equal(readFileSync(overwrite.output, "utf8"), "untouched");
});

test("design carries only successful applied readings, rechecked on Open", t => {
  const replay = run(t, [row(), row("unknown")], { design: true });
  assert.equal(replay.status, 0, replay.stderr);
  const file = JSON.parse(readFileSync(replay.output, "utf8"));
  assert.equal(file.app, "519-chester-designer");
  assert.equal(file.appliedTape.length, 1);
  assert.equal(file.appliedTape[0].elementId, "door-tape");
  assert.equal(file.appliedTape[0].dimension, "opening.width");
  assert.equal(file.appliedTape[0].afterMm, file.current.elements["door-tape"].width);
});
