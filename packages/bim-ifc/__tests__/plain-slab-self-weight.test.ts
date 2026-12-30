// SPDX-License-Identifier: Apache-2.0
/**
 * @jest-environment node
 *
 * A plain slab (`arch.slab`) states its own weight in the field a deck does. A slab on the ground, with no span
 * direction, stays quiet with or without one.
 */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, executeCommand, fieldProviderRegistry, withUpgradePolicy, type Command, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { withModelStatePacks } from "@permitzip/bim-kernel/packs";
import { structuralLoadPath } from "@permitzip/bim-pack-structural";
import { exportIfc } from "../src";

installFirstPartyAddOns();

const FT = 304.8;
const WEIGHT = "struct.deck_self_weight";
const run = (model: ModelState, command: object): ModelState => withUpgradePolicy(() => true, () => {
  const result = executeCommand(model, command as Command);
  if (!result.ok) throw new Error(result.error.message);
  return { ...result.model, revision: (model.revision + 1) as Revision };
});

/** A 20 ft square plain slab on two beams, spanning between them unless `span` is left out. */
function slabOnBeams(span: number | undefined, values: Record<string, number> = {}): ModelState {
  let model: ModelState = { modelId: "plain-slab", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  model = run(model, { type: "create_level", levelId: "L2", name: "Level 2", elevationMm: 10 * FT });
  for (const [id, x] of [["b1", 0], ["b2", 20]] as const) {
    model = run(model, { type: "create_element", elementId: id, levelId: "L2", kind: "beam", classId: "struct.beam_steel", placement: { kind: "line", start: { x: x * FT, y: 0 }, end: { x: x * FT, y: 20 * FT } }, values: { "struct.section": "W16X26" } });
  }
  const outline = [{ x: 0, y: 0 }, { x: 20 * FT, y: 0 }, { x: 20 * FT, y: 20 * FT }, { x: 0, y: 20 * FT }];
  return run(model, { type: "create_element", elementId: "S-1", levelId: "L2", kind: "slab", classId: "arch.slab", size: { thicknessMm: 150 }, placement: { kind: "area", outline, ...(span === undefined ? {} : { spanDirectionDeg: span }) }, values: { mark: "S-1", ...values } });
}
const read = (model: ModelState) => withModelStatePacks(model, () => {
  const path = structuralLoadPath(model);
  return { named: path.problems.filter((p) => p.includes("self-weight")), plf: Math.round((path.beams.find((b) => (b.id as string) === "b1")!.uniformDead * 0.3048) / 4.4482216152605) };
});

it("offers one self-weight field on a plain slab and on each deck, and none on a wall", () => {
  withModelStatePacks(slabOnBeams(0), () => {
    const fields = (classId: string) => fieldProviderRegistry().fieldsFor(classId).filter((f) => f.path === WEIGHT).map((f) => [f.label, f.unit]);
    for (const classId of ["arch.slab", "struct.floor_deck", "struct.roof_deck", "struct.metal_deck"]) expect(fields(classId)).toEqual([["Self-weight", "psf"]]);
    expect(fields("arch.wall")).toEqual([]);
  });
});

it("carries a stated weight to the beam, and leaves a slab with no span direction quiet", () => {
  // The beam alone is 26 plf; 50 psf over 10 ft adds 500.
  expect(read(slabOnBeams(0))).toEqual({ named: ["S-1 has no stated self-weight, so its own weight isn't counted"], plf: 26 });
  expect(read(slabOnBeams(0, { [WEIGHT]: 50 }))).toEqual({ named: [], plf: 526 });
  expect(read(slabOnBeams(undefined))).toEqual({ named: [], plf: 26 });
  expect(read(slabOnBeams(undefined, { [WEIGHT]: 50 }))).toEqual({ named: [], plf: 26 });
});

it("goes out to IFC under the deck's property", () => {
  const model = slabOnBeams(0, { [WEIGHT]: 50 });
  const { text } = withModelStatePacks(model, () => exportIfc({ model, project: { id: "plain-slab", name: "Made up" }, timeStamp: "2026-12-30T00:00:00" }));
  expect(text.match(/'DeckSelfWeight',\$,IFCREAL\(50\.\)/g)).toHaveLength(1);
});
