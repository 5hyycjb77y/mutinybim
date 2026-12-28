/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, DEFAULT_SETTINGS, executeCommand, sha384Digest, withUpgradePolicy, type Command, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { checkTimedVehiclePair } from "@permitzip/bim-moves";
import { checks, checkScriptOutput, searchReference, kitDeclarations, kitExample, lintScript, runScript, sliceModel, type TimedVehicleSpec } from "../src";
import example from "../examples/check-timed-vehicle-pair";
import { showcaseTimedVehiclePairSheet, TIMED_VEHICLE_PAIR_GROUP } from "../../bim-first-party/src/seed/showcase-timed-vehicle-pair";
import { isShowcaseStudyGroup } from "../../bim-first-party/src/seed/showcase-takeoff";
import { typeCheck } from "./support/type-check";

jest.mock("@permitzip/bim-moves", () => {
  const actual: typeof import("@permitzip/bim-moves") = jest.requireActual("@permitzip/bim-moves");
  return { ...actual, checkTimedVehiclePair: jest.fn(actual.checkTimedVehiclePair) };
});

const box = (id: string) => ({ id, x: [-1000, 1000], y: [-500, 500], z: [0, 1000] } as const);
const a: TimedVehicleSpec = { id: "A", pieces: [box("A")], start: { x: -5000, y: 0, headingDeg: 0 }, legs: [{ kind: "straight", lengthMm: 10000, speed: 1 }] };
const b = (startS: number): TimedVehicleSpec => ({ id: "B", pieces: [box("B")], start: { x: 0, y: -7990, headingDeg: 90 }, startS, legs: [{ kind: "straight", lengthMm: 10000, speed: 1 }] });
const cloned = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const digest = (v: unknown) => sha384Digest(new TextEncoder().encode(canonicalJson(v)));

it("discovers the shared-clock check, and reproduces the delayed and simultaneous example", async () => {
  expect(searchReference("checks.timedVehiclePair", 3).map(hit => hit.name)).toContain("checks.timedVehiclePair");
  expect(kitExample("check-timed-vehicle-pair")?.source).toContain("checks.timedVehiclePair");
  for (const [delay, state] of [[5, "clear"], [0, "blocked"]] as const) {
    const request = [a, b(delay)] as const;
    const result = await checks.timedVehiclePair(request);
    expect(result.check).toMatchObject({ ok: true, answer: { state } });
    expect(await checks.timedVehiclePair(request, { witness: cloned(result.witness) })).toEqual(result);
  }
  const unresolved = await checks.timedVehiclePair([a, { ...b(0), startS: [0,0] }]);
  expect(unresolved.check).toMatchObject({ ok: true, answer: { state: "not-proven" } });
});

it("never calls the native solve on malformed, stale or unsealed receipts", async () => {
  const input = [a,b(0)] as const;
  const stored = await checks.timedVehiclePair(input);
  const witness = stored.witness as Record<string, unknown>;
  const native = jest.mocked(checkTimedVehiclePair);
  native.mockClear();
  const getter = jest.fn(() => witness);
  const envelopeGetter = { get witness() { return getter(); } };
  const nested = Object.defineProperty({ ...witness }, "request", { enumerable: true, get: getter });
  const inherited = Object.create({ witness }) as { witness: unknown };
  const hidden = Object.defineProperty(cloned(witness), "hidden", { value: true });
  for (const replay of [envelopeGetter, inherited, { witness: nested }, { witness: hidden }, { witness: undefined }, { witness: { ...witness, answer: { state: "fake" } } }, { witness, extra: true }]) {
    expect(await checks.timedVehiclePair(input, replay)).toMatchObject({ witness: null, check: { ok: false, reason: "shape" } });
  }
  expect(await checks.timedVehiclePair([a,b(5)], { witness })).toMatchObject({ witness: null, check: { ok: false, reason: "stale" } });
  expect(await checks.timedVehiclePair(input, { witness: { ...witness, digest: "forged" } })).toMatchObject({ witness: null, check: { ok: false, reason: "seal" } });
  expect(native).not.toHaveBeenCalled();
  expect(getter).not.toHaveBeenCalled();

  // A shape-valid attacker can recompute the public seal; replay still
  // rejects the false answer against the deterministic native query.
  const falseAnswer = { state: "clear", a: "A", b: "B", gapMm: 1000, whenS: 0 };
  const body = { schema: witness.schema, request: witness.request, answer: falseAnswer };
  expect(await checks.timedVehiclePair(input, { witness: { ...body, digest: digest(body) } })).toMatchObject({ witness: null, check: { ok: false, reason: "answer" } });
  expect(native).toHaveBeenCalledTimes(1);
});


it("runs the standalone example through the script runner and virtual kit types", async () => {
  const source = kitExample("check-timed-vehicle-pair")!.source;
  expect(lintScript(source)).toEqual([]);
  expect(typeCheck(new Map([["/kit/bim-script.d.ts", kitDeclarations()], ["/ex/check-timed-vehicle-pair.ts", source]]))).toEqual([]);
  const empty: ModelState = { modelId: "clock-example", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const commands: Command[] = [{ type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 }, ...showcaseTimedVehiclePairSheet()];
  const model = commands.reduce((before, command) => {
    const result = withUpgradePolicy(() => true, () => executeCommand(before, command));
    if (!result.ok) throw Error(`${command.type}: ${result.error.message}`);
    return result.model;
  }, empty);
  expect(Object.values(model.elements).some(e => e.kind === "sheet" && e.number === "G-471")).toBe(true);
  // The study parts must not leak into the building’s live takeoff schedules.
  expect(isShowcaseStudyGroup(TIMED_VEHICLE_PAIR_GROUP)).toBe(true);
  expect(model.elements["showcase-clock-a"]).toMatchObject({ groupId: TIMED_VEHICLE_PAIR_GROUP });
  expect(model.elements["showcase-clock-b"]).toMatchObject({ groupId: TIMED_VEHICLE_PAIR_GROUP });
  const values = {};
  const output = await runScript(example, { slice: sliceModel(model, example.manifest.reads), values, scriptHash: "sha256:clock-example" });
  expect(checkScriptOutput(model, output, { pictures: false }).ok).toBe(true);
  expect(output.kind === "edits" ? output.batches.flatMap(b => b.commands) : []).toEqual([]);
  expect(output.report?.map(r => r.value)).toMatchObject([{ state: "clear" }, { state: "blocked" }]);
  const moved = withUpgradePolicy(() => true, () => executeCommand(model, { type: "move_elements", ids: ["showcase-clock-b"], delta: { x: 20000, y: 0 } }));
  if (!moved.ok) throw Error(moved.error.message);
  const revised = await runScript(example, { slice: sliceModel(moved.model, example.manifest.reads), values, scriptHash: "sha256:clock-example-2" });
  expect(revised.report?.map(r => r.value)).toMatchObject([{ state: "clear" }, { state: "clear" }]);
}, 120_000);
