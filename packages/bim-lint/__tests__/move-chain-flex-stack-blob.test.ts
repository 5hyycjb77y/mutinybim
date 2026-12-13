/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { blobMembraneRadius, checkChainMove, stackHeight, type ChainMove, type FlexPart } from "../src";
import type { PlanarChain } from "../src/geometry/chain";

// Closed-form cases for FLEX STACK (gathered pleats) and BLOB (inflatables). Section plane xz
// (u = x, v = z); every obstacle is a box part.
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
type Box = [id: string, size: number[], x: number, z: number];
function model(boxes: Box[]): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  for (const [id, size, x, z] of boxes) elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: [0, 0, 0], size }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x, y: 0 }, offsetMm: z, rotationDeg: 0, values: {}, mark: id }));
  return { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const lim = (value: number, unit: "mm" | "ratio" | "count" = "mm") => ({ value, unit, source: "maker's data sheet (synthetic)" });

// A roman shade: head rail at z = 0, bar on a vertical slide, drop 2000 → stop. Ten pleats of
// 200 mm gather on the bar; each stacks 6 mm (two layers and a batten), 10 % loose, and reaches
// 60 mm either side. A downstand beam in front (x 40..300, soffit z = -300) and a window handle
// (x 65..85, z -1300..-1250).
// Closed form: gathered r = 2000 − d, k = ⌊r/200⌋ folded, h = 6.6k + 200 while k < 10.
// The bundle's top (−d + h) meets the soffit at d = 546.2 (k = 7): travel 1453.8.
const shadeChain: PlanarChain = { ground: "head", driver: "drop", links: [{ id: "head" }, { id: "bar" }],
  joints: [{ id: "drop", kind: "P", a: "head", b: "bar", line: { at: [0, 0], dir: [0, -1] }, point: [0, 0] }] };
const pleats = (depth: number, joint = true): FlexPart => ({ id: "pleats", template: "STACK", w: [-500, 500], rail: { link: "bar", at: [0, 0], dir: [0, 1] },
  ...(joint ? { stacked: { joint: "drop", base: 2000, ratio: -1 } } : {}),
  limits: { count: lim(10, "count"), pitch: lim(6), loose: lim(0.1, "ratio"), fold: lim(200), depth: lim(depth) } });
const drape: FlexPart = { id: "drape", template: "BAND", w: [-500, 500], a: { link: "head", at: [0, 0] }, b: { link: "bar", at: [0, 0] }, limits: { dev: lim(10), thick: lim(1) } };
const shade = (flex: FlexPart[], to: number): [ModelState, ChainMove] => [
  model([["bar", [40, 1000, 30], 0, -2000], ["beam", [260, 1000, 300], 170, -150], ["handle", [20, 40, 50], 75, -1275]]),
  { kind: "chain", chain: shadeChain, frame: { originMm: [0, 0, 0], plane: "xz" }, links: { bar: "bar" }, from: 2000, to, start: { bar: { x: 0, y: -2000, deg: 0 } }, flex }];

describe("FLEX STACK: a pleated bundle that grows as it gathers", () => {
  const part = pleats(60) as Extract<FlexPart, { template: "STACK" }>;
  it("bounds the bundle by folded pleats plus the one still folding, and drops to n·p(1+g) only when surely all gathered", () => {
    expect(stackHeight(part, [0, 0])).toBeCloseTo(200, 9);
    expect(stackHeight(part, [199.999, 199.999])).toBeCloseTo(200, 9);
    expect(stackHeight(part, [200, 200])).toBeCloseTo(206.6, 9); // an exact multiple is never undercounted
    expect(stackHeight(part, [1400, 1400])).toBeCloseTo(246.2, 9);
    expect(stackHeight(part, [1999.9, 1999.9])).toBeCloseTo(259.4, 9);
    expect(stackHeight(part, [2100, 2100])).toBeCloseTo(66, 9);
    // An interval reaching the full length still takes the worst value below it.
    expect(stackHeight(part, [1900, 2100])).toBeCloseTo(259.4, 9);
    // The design note's K1 venetian stack: 60 × 2.0 × 1.10 = 132 when fully gathered.
    const k1 = { ...part, limits: { count: lim(60, "count"), pitch: lim(2), loose: lim(0.1, "ratio"), fold: lim(30), depth: lim(30) } } as typeof part;
    expect(stackHeight(k1, [1801, 1801])).toBeCloseTo(132, 9);
  });

  it("never undercounts against the closed form, sampled across random shades and travel intervals", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 2000; i++) {
      const n = 1 + Math.floor(rnd() * 40), p = 0.5 + rnd() * 20, g = rnd() * 0.5, s = 5 + rnd() * 300, per = p * (1 + g);
      const sp = { ...part, limits: { count: lim(n, "count"), pitch: lim(p), loose: lim(g, "ratio"), fold: lim(s), depth: lim(10) } } as typeof part;
      const a = rnd() * n * s * 1.1, b = a + rnd() * rnd() * n * s * 0.5, h = stackHeight(sp, [a, b]);
      for (let j = 0; j <= 20; j++) {
        const r = Math.min(a + (b - a) * j / 20, n * s), k = Math.min(n, Math.floor(r / s + 1e-12));
        expect(k < n ? k * per + Math.max(s, per) : n * per).toBeLessThanOrEqual(h);
      }
    }
  });

  it("a bar raised to 600 mm or 560 mm leaves the bundle under the beam: Clear, resting on the pleat limits and the fold order", () => {
    for (const to of [600, 560]) {
      const a = checkChainMove(...shade([pleats(60), drape], to), []);
      expect(a.unresolvedEvidence).toEqual([]);
      expect(a.state).toBe("clear");
      expect(a.coverage).toEqual(expect.arrayContaining([{ id: "pleats", grade: "outer", reason: "flex-envelope:STACK" }]));
      expect(a.proof.assumes.map((x) => x.id)).toEqual(expect.arrayContaining(["flex:pleats:count", "flex:pleats:pitch", "flex:pleats:fold", "flex:pleats:depth", "flex:pleats:folds-in-order"]));
    }
  });

  it("raised all the way, the bundle may meet the beam's soffit at 1453.8 mm of travel: Not proven from there, never Blocked", () => {
    const a = checkChainMove(...shade([pleats(60), drape], 0), []);
    expect(a.state).toBe("not-proven");
    expect(a.contacts).toEqual([]);
    expect(a.unresolvedEvidence).toEqual([{ obstacleId: "beam", reason: "flex-envelope-overlap:STACK", travel: expect.any(Number) }]);
    expect(a.unresolvedEvidence[0]!.travel).toBeLessThanOrEqual(1453.8 + 1e-6);
    expect(a.unresolvedEvidence[0]!.travel).toBeGreaterThan(1440);
  });

  it("without a joint the worst bundle (9 folded + 1 folding = 259.4) holds all the way: the soffit is met by 1440.6", () => {
    const a = checkChainMove(...shade([pleats(60, false), drape], 0), []);
    expect(a.unresolvedEvidence[0]).toMatchObject({ obstacleId: "beam", reason: "flex-envelope-overlap:STACK" });
    expect(a.unresolvedEvidence[0]!.travel).toBeLessThanOrEqual(1440.6 + 1e-6);
    expect(a.unresolvedEvidence[0]!.travel).toBeGreaterThan(1430);
  });

  it("pleats reaching 70 mm may brush the handle once the bundle's top passes it (d = 1513.2, travel 486.8)", () => {
    const a = checkChainMove(...shade([pleats(70), drape], 0), []);
    expect(a.unresolvedEvidence[0]).toMatchObject({ obstacleId: "handle", reason: "flex-envelope-overlap:STACK" });
    expect(a.unresolvedEvidence[0]!.travel).toBeLessThanOrEqual(486.8 + 1e-6);
    expect(a.unresolvedEvidence[0]!.travel).toBeGreaterThan(470);
  });

  it("a missing fold or a fractional count is Not proven and names the key", () => {
    const noFold = { ...pleats(60), limits: { ...(pleats(60) as { limits: object }).limits, fold: undefined } } as FlexPart;
    expect(checkChainMove(...shade([noFold], 0), []).unresolvedEvidence).toEqual([{ obstacleId: "pleats", reason: "flex-limit-undeclared:fold", travel: 0 }]);
    const half = { ...pleats(60), limits: { ...(pleats(60) as { limits: object }).limits, count: lim(9.5, "count") } } as FlexPart;
    expect(checkChainMove(...shade([half], 0), []).unresolvedEvidence[0]).toMatchObject({ reason: "flex-limit-invalid:count" });
  });
});

// A dock bag on a lifting deck (the design note's L1): deck on a vertical slide from z = -50 to
// 300, the bag centred 1000 mm out. A pit wall at x = wallX.
const lift: PlanarChain = { ground: "pit", driver: "lift", links: [{ id: "pit" }, { id: "deck" }],
  joints: [{ id: "lift", kind: "P", a: "pit", b: "deck", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0] }] };
const bag = (limits: object): FlexPart => ({ id: "bag", template: "BLOB", w: [-500, 500], carrier: { link: "deck", at: [1000, 0] }, limits } as FlexPart);
const dock = (wallX: number, flex: FlexPart[]): [ModelState, ChainMove] => [model([["deck", [100, 1000, 20], 0, -50], ["wall", [90, 1000, 400], wallX + 45, -200]]),
  { kind: "chain", chain: lift, frame: { originMm: [0, 0, 0], plane: "xz" }, links: { deck: "deck" }, from: -50, to: 300, start: { deck: { x: 0, y: -50, deg: 0 } }, flex }];
const box = { halfW: lim(1000), halfH: lim(300) };
// Membrane: a loop of 1800 mm through the carrier point, 10 % stretch, 4 mm wall: r = 990 + 2 = 992.
const membrane = { perimeter: lim(1800), stretch: lim(0.1, "ratio"), thick: lim(4) };

describe("FLEX BLOB: an inflatable bounded by a declared box or by its membrane", () => {
  it("L1: a 1000 × 300 half-box clears a wall at 2010 and may reach one at 1990", () => {
    const a = checkChainMove(...dock(2010, [bag(box)]), []);
    expect(a.state).toBe("clear");
    expect(a.proof.assumes.map((x) => x.id)).toEqual(expect.arrayContaining(["flex:bag:halfW", "flex:bag:halfH", "flex:bag:relief-holds"]));
    expect(checkChainMove(...dock(1990, [bag(box)]), []).unresolvedEvidence).toEqual([{ obstacleId: "wall", reason: "flex-envelope-overlap:BLOB", travel: 0 }]);
  });

  it("the membrane bound needs no pressure: P(1+ε)/2 + t/2 = 992 clears a wall at 2000, not one at 1988", () => {
    expect(blobMembraneRadius(bag(membrane) as Extract<FlexPart, { template: "BLOB" }>)).toBeCloseTo(992, 9);
    const a = checkChainMove(...dock(2000, [bag(membrane)]), []);
    expect(a.state).toBe("clear");
    expect(a.proof.assumes.map((x) => x.id)).toEqual(expect.arrayContaining(["flex:bag:perimeter", "flex:bag:stretch", "flex:bag:membrane-intact"]));
    expect(checkChainMove(...dock(1988, [bag(membrane)]), []).state).toBe("not-proven");
  });

  it("with both declared, either region clearing is enough (the bag lies in both)", () => {
    // At 1995 the box (to 2000) overlaps but the membrane disc (to 1992) clears.
    expect(checkChainMove(...dock(1995, [bag({ ...box, ...membrane })]), []).state).toBe("clear");
    expect(checkChainMove(...dock(1990, [bag({ ...box, ...membrane })]), []).state).toBe("not-proven");
  });

  it("a half-declared set is Not proven and names the missing key", () => {
    expect(checkChainMove(...dock(2010, [bag({ halfW: lim(1000) })]), []).unresolvedEvidence).toEqual([{ obstacleId: "bag", reason: "flex-limit-undeclared:halfH", travel: 0 }]);
    expect(checkChainMove(...dock(2010, [bag({ ...box, perimeter: lim(1800) })]), []).unresolvedEvidence[0]).toMatchObject({ reason: "flex-limit-undeclared:stretch" });
    expect(checkChainMove(...dock(2010, [bag({})]), []).unresolvedEvidence[0]).toMatchObject({ reason: "flex-limit-undeclared:halfW" });
  });
});
