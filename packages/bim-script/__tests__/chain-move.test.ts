/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import type { ChainMoveAnswer } from "@permitzip/bim-moves";
import { checks, defineScript, runScript, sliceModel, units } from "../src";

installFirstPartyAddOns();
// A crank-rocker in plan (mm): ground pivots (0,0) and (400,0), crank 100, coupler 400, rocker 300,
// each a 20 mm bar drawn at crank 0°. Coupler and rocker sit 1000 mm above the crank.
const D = { ground: 400, crank: 100, coupler: 400, rocker: 300 };
const L = Math.hypot(D.ground - D.crank, 0), along = (D.coupler ** 2 - D.rocker ** 2 + L * L) / (2 * L), h = Math.sqrt(D.coupler ** 2 - along ** 2);
const C = [D.crank + along, h] as const, couplerDeg = Math.atan2(h, along) * 180 / Math.PI, rockerDeg = Math.atan2(C[1], C[0] - D.ground) * 180 / Math.PI;
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
const box = (center: number[], size: number[]) => ({ kind: "box", center, size });

function model(post: { x: number; y: number }): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, len: number, position: { x: number; y: number }, rotationDeg: number, offsetMm: number) => {
    elements.push(row(id + "-type", "part_type", { definition: {
      familyName: "Bar", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [box([len / 2, 0, 0], [len, 20, 100])], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    } }), row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm, rotationDeg, values: {}, mark: id }));
  };
  part("crank-bar", D.crank, { x: 0, y: 0 }, 0, 0);
  part("coupler-bar", D.coupler, { x: D.crank, y: 0 }, couplerDeg, 1000);
  part("rocker-bar", D.rocker, { x: D.ground, y: 0 }, rockerDeg, 1000);
  part("post", 20, { x: post.x - 10, y: post.y }, 0, 0);
  return { modelId: "chain", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}

const script = defineScript({ kind: "layout", parameters: {}, reads: { all: true }, run(ctx) {
  const a = checks.move(ctx, { kind: "chain", frame: { originMm: [0, 0, 0], plane: "xy" },
    chain: { ground: "ground", driver: "input", links: [{ id: "ground" }, { id: "crank" }, { id: "coupler" }, { id: "rocker" }],
      joints: [
        { id: "input", kind: "R", a: "ground", b: "crank", at: { a: [0, 0], b: [0, 0] } },
        { id: "crankPin", kind: "R", a: "crank", b: "coupler", at: { a: [D.crank, 0], b: [0, 0] } },
        { id: "rockerPin", kind: "R", a: "coupler", b: "rocker", at: { a: [D.coupler, 0], b: [D.rocker, 0] } },
        { id: "output", kind: "R", a: "rocker", b: "ground", at: { a: [0, 0], b: [D.ground, 0] } },
      ] },
    links: { crank: "crank-bar", coupler: "coupler-bar", rocker: "rocker-bar" },
    start: { crank: { x: 0, y: 0, deg: 0 }, coupler: { x: D.crank, y: 0, deg: couplerDeg }, rocker: { x: D.ground, y: 0, deg: rockerDeg } },
    from: units.deg(0), to: units.deg(360) });
  ctx.report("chain", { state: a.state, first: a.firstContact, travel: a.prefix.travel, verdict: a.proof.verdict, digest: a.proof.witness.digest });
} });
const run = (m: ModelState) => runScript(script, { slice: sliceModel(m, { all: true }, [], [], {}, { moveLinkInventoryComplete: true }), values: {}, scriptHash: "sha256:chain" });

it("checks.move kind chain runs through the typed kit: Clear past a far post, Blocked by a post in the crank's path", async () => {
  const far = await run(model({ x: 200, y: -300 }));
  const clear = far.report?.[0]?.value as unknown as Pick<ChainMoveAnswer, "state"> & { verdict: string; travel: number; digest: string };
  expect(clear).toMatchObject({ state: "clear", verdict: "clear", travel: 360 });
  expect(clear.digest).toMatch(/^sha256:/);
  const near = await run(model({ x: 0, y: 80 }));
  const blocked = near.report?.[0]?.value as unknown as { state: string; verdict: string; first: ChainMoveAnswer["firstContact"] };
  expect(blocked).toMatchObject({ state: "blocked", verdict: "blocked", first: { linkId: "crank", obstacleId: "post" } });
  const firstDeg = (Math.acos(10 / Math.hypot(70, 10)) - Math.atan2(10, 70)) * 180 / Math.PI;
  expect(blocked.first!.at[0]).toBeLessThanOrEqual(firstDeg);
  expect(blocked.first!.at[1]).toBeGreaterThanOrEqual(firstDeg);
});

it("a chain check counts toward the run's reviewed output (U3): moving the post changes it", async () => {
  const a = await run(model({ x: 200, y: -300 })), b = await run(model({ x: 200, y: -300 })), c = await run(model({ x: 210, y: -300 }));
  const checksOf = (o: unknown) => (o as { moveChecks?: { count: number; digest: string } }).moveChecks;
  expect(checksOf(a)?.count).toBe(1);
  expect(checksOf(b)).toEqual(checksOf(a));
  expect(checksOf(c)?.digest).not.toBe(checksOf(a)?.digest);
});
