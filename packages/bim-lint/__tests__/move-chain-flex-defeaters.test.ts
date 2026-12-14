/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove, flexDefeaters, flexWidth, FLEX_DEFEATERS, type ChainMove, type FlexPart } from "../src";
import type { PlanarChain } from "../src/geometry/chain";

// A high-speed fabric door in a loading bay, in section (plane xz: u = x across the door's plane,
// v = z up, w = y along its width). The fabric hangs from the head at z = 0 to a bottom bar on a
// vertical slide; raising the bar from a 3000 mm drop to 0 opens the door. The fabric is 3000 mm
// wide (w ∈ [-1500, 1500]) and runs in zip guides; its edge may run 25 mm further into each
// guide (edge allowance), and it may bulge 40 mm out of plane between them (dev), 2 mm thick.
// Closed form: the envelope is |x| ≤ dev + t/2 = 41, |y| ≤ 1500 + 25 = 1525, z over the span.
//  - a guide post in the door's plane with its inner face at y = 1525 + g: clear iff g > 0;
//  - a sprinkler main running along y in front of the door, its back face at x = 41 + g: clear iff g > 0.
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
type Box = [id: string, size: number[], x: number, y: number, z: number];
function model(boxes: Box[]): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  for (const [id, size, x, y, z] of [["bar", [60, 2900, 40], 0, 0, -3000] as Box, ...boxes]) elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: [0, 0, 0], size }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x, y }, offsetMm: z, rotationDeg: 0, values: {}, mark: id }));
  return { modelId: "bay", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const chain: PlanarChain = {
  ground: "head", driver: "drop", links: [{ id: "head" }, { id: "bar" }],
  joints: [{ id: "drop", kind: "P", a: "head", b: "bar", line: { at: [0, 0], dir: [0, -1] }, point: [0, 0] }],
};
const lim = (value: number) => ({ value, unit: "mm" as const, source: "maker's data sheet (synthetic)" });
const door = (o: { dev?: number; edge?: number | null; guided?: boolean; active?: string[] } = {}): FlexPart => ({
  id: "door", template: "BAND", w: [-1500, 1500], guided: o.guided ?? true, a: { link: "head", at: [0, 0] }, b: { link: "bar", at: [0, 0] },
  ...(o.active ? { activeDefeaters: o.active } : {}),
  limits: { dev: lim(o.dev ?? 40), thick: lim(2), ...(o.edge === null ? {} : { edge: lim(o.edge ?? 25) }) } });
const spec = (flex: FlexPart[]): ChainMove => ({ kind: "chain", chain, frame: { originMm: [0, 0, 0], plane: "xz" }, links: { bar: "bar" },
  from: 3000, to: 0, start: { bar: { x: 0, y: -3000, deg: 0 } }, flex });
/** A guide post in the door's plane (x −30..30), full height, inner face at y = 1525 + g. */
const post = (g: number): Box => ["post", [60, 100, 4000], 0, 1525 + g + 50, -1500];
/** A sprinkler main along y in front of the door at z = −500, back face at x = 41 + g. */
const main = (g: number): Box => ["main", [20, 4000, 20], 41 + g + 10, 0, -500];

describe("FLEX in 3D: the section extruded over w plus the edge allowance", () => {
  it("grows w by the edge at both ends, outward", () => {
    const [lo, hi] = flexWidth(door());
    expect(lo).toBeLessThanOrEqual(-1525);
    expect(lo).toBeGreaterThan(-1525 - 1e-9);
    expect(hi).toBeGreaterThanOrEqual(1525);
    expect(hi).toBeLessThan(1525 + 1e-9);
    expect(flexWidth(door({ guided: false, edge: null }))).toEqual([-1500, 1500]);
  });

  it("a guide post 0.5 mm beyond the edge allowance is clear; 0.5 mm inside it is Not proven, never Blocked", () => {
    const clear = checkChainMove(model([post(0.5)]), spec([door()]), []);
    expect(clear.unresolvedEvidence).toEqual([]);
    expect(clear.state).toBe("clear");
    expect(clear.proof.assumes.map((x) => x.id)).toEqual(expect.arrayContaining(["flex:door:edge", "flex:door:edge-in-guides", "flex:door:dev"]));
    const hit = checkChainMove(model([post(-0.5)]), spec([door()]), []);
    expect(hit.state).toBe("not-proven");
    expect(hit.contacts).toEqual([]);
    expect(hit.unresolvedEvidence).toEqual([{ obstacleId: "post", reason: "flex-envelope-overlap:BAND", travel: 0 }]);
  });

  it("without the allowance the same post would pass: the edge is what catches it, and staying inside w is listed", () => {
    const a = checkChainMove(model([post(-0.5)]), spec([door({ guided: false, edge: null })]), []);
    expect(a.state).toBe("clear");
    expect(a.proof.assumes.map((x) => x.id)).toContain("flex:door:within-w");
  });

  it("a sprinkler main in front of the door: clear past dev + t/2, Not proven inside it, and more bulge (wind) reaches it", () => {
    expect(checkChainMove(model([main(0.5)]), spec([door()]), []).state).toBe("clear");
    const near = checkChainMove(model([main(-0.5)]), spec([door()]), []);
    expect(near.state).toBe("not-proven");
    expect(near.unresolvedEvidence[0]).toMatchObject({ obstacleId: "main", reason: "flex-envelope-overlap:BAND" });
    // dev 40 → 60 (a gust): dev + t/2 = 61 > 41.5, the bulge may reach the main.
    expect(checkChainMove(model([main(0.5)]), spec([door({ dev: 60 })]), []).state).toBe("not-proven");
  });

  it("a guided part with no edge is Not proven with flex-limit-undeclared:edge; a negative one is invalid", () => {
    expect(checkChainMove(model([post(100)]), spec([door({ edge: null })]), []).unresolvedEvidence)
      .toEqual([{ obstacleId: "door", reason: "flex-limit-undeclared:edge", travel: 0 }]);
    expect(checkChainMove(model([post(100)]), spec([door({ edge: -1 })]), []).unresolvedEvidence[0]).toMatchObject({ reason: "flex-limit-invalid:edge" });
  });

  it("raising the edge allowance never turns Not proven into Clear", () => {
    let wasNotProven = false;
    for (const edge of [0, 10, 24, 25.4, 25.6, 40, 100]) {
      const s = checkChainMove(model([post(0.5)]), spec([door({ edge })]), []).state; // face at y = 1525.5
      expect(s).toBe(edge < 25.5 ? "clear" : "not-proven");
      if (wasNotProven) expect(s).not.toBe("clear");
      wasNotProven ||= s === "not-proven";
    }
  });
});

describe("FLEX defeaters: listed with every answer, any one active ⇒ Not proven", () => {
  it("lists the template's defeaters and the shared ones as assumptions on a Clear", () => {
    const a = checkChainMove(model([post(100)]), spec([door()]), []);
    expect(a.state).toBe("clear");
    const ids = a.proof.assumes.map((x) => x.id);
    for (const d of [...FLEX_DEFEATERS.BAND, ...FLEX_DEFEATERS.ALL]) expect(ids).toContain(`flex:door:defeater-off:${d.id}`);
    expect(ids).toContain("flex:door:defeater-off:off-guide");
  });

  it("a forklift knocks the curtain out of its guides (M065 breakaway): Not proven, flex-defeater-active:off-guide", () => {
    const a = checkChainMove(model([post(100)]), spec([door({ active: ["off-guide"] })]), []);
    expect(a.state).toBe("not-proven");
    expect(a.contacts).toEqual([]);
    expect(a.unresolvedEvidence).toEqual([{ obstacleId: "door", reason: "flex-defeater-active:off-guide", travel: 0 }]);
    expect(a.coverage).toEqual(expect.arrayContaining([{ id: "door", grade: "unknown", reason: "flex-defeater-active:off-guide" }]));
    const ids = a.proof.assumes.map((x) => x.id);
    expect(ids).not.toContain("flex:door:defeater-off:off-guide");
    expect(ids).toContain("flex:door:defeater-off:over-design-pressure"); // the rest are still listed
    expect(a.prefix.travel).toBe(0);
  });

  it("an unknown defeater id, or one from another template, is refused", () => {
    const typo = checkChainMove(model([post(100)]), spec([door({ active: ["breakaway"] })]), []);
    expect(typo.state).toBe("not-proven");
    expect(typo.unresolvedEvidence).toEqual([{ obstacleId: "door", reason: "flex-defeater-unknown:breakaway", travel: 0 }]);
    const wrong = checkChainMove(model([post(100)]), spec([door({ active: ["burst"] })]), []); // a BLOB defeater on a BAND
    expect(wrong.unresolvedEvidence[0]).toMatchObject({ reason: "flex-defeater-unknown:burst" });
    const empty = checkChainMove(model([post(100)]), spec([door({ active: [] })]), []);
    expect(empty.state).toBe("clear");
  });

  it("a shared defeater counts on any template; every template has its own list", () => {
    const worn = checkChainMove(model([post(100)]), spec([door({ active: ["wear-past-inspection"] })]), []);
    expect(worn.unresolvedEvidence).toEqual([{ obstacleId: "door", reason: "flex-defeater-active:wear-past-inspection", travel: 0 }]);
    const coil = { id: "roll", template: "COIL", w: [-1500, 1500], axis: { link: "head", at: [0, 200] }, limits: {} } as FlexPart;
    expect(flexDefeaters(coil).map((x) => x.id)).toEqual(["coil-telescoping", "fabric-creased", "debris-wound-in", "bar-inside-coil", "limit-not-tested", "seismic-not-covered", "wear-past-inspection"]);
    for (const t of ["BAND", "COIL", "STACK", "BLOB"] as const) expect(FLEX_DEFEATERS[t].length).toBeGreaterThan(2);
  });

  it("a defeater on a part with a missing limit still lists the rest, and reports both", () => {
    const a = checkChainMove(model([post(100)]), spec([door({ edge: null, active: ["ice-snow-load"] })]), []);
    expect(a.unresolvedEvidence.map((e) => e.reason)).toEqual(["flex-defeater-active:ice-snow-load", "flex-limit-undeclared:edge"]);
    expect(a.proof.assumes.map((x) => x.id)).toContain("flex:door:defeater-off:off-guide");
  });
});
