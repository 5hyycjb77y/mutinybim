/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove, coilRadius, type ChainMove, type FlexPart } from "../src";
import type { PlanarChain } from "../src/geometry/chain";

// A roll-up fire curtain in section (plane xz: u = x, v = z). The bottom bar hangs on a vertical
// slide; its drop below the head is the driver. Raising it from 3000 to 0 winds 3000 mm of fabric
// onto a drum at z = 200. A sprinkler head sits over the drum; a light fixture beside the curtain.
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function model(sprinklerZ: number, fixtureX: number): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, size: number[], x: number, z: number) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: [0, 0, 0], size }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x, y: 0 }, offsetMm: z, rotationDeg: 0, values: {}, mark: id }));
  part("bar", [60, 1200, 40], 0, -3000);
  part("sprinkler", [20, 20, 30], 0, sprinklerZ);
  part("fixture", [20, 300, 300], fixtureX, -1500);
  return { modelId: "curtain", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const chain: PlanarChain = {
  ground: "head", driver: "drop", links: [{ id: "head" }, { id: "bar" }],
  joints: [{ id: "drop", kind: "P", a: "head", b: "bar", line: { at: [0, 0], dir: [0, -1] }, point: [0, 0] }],
};
const lim = (value: number, unit: "mm" | "ratio" = "mm") => ({ value, unit, source: "maker's data sheet (synthetic)" });
const coil = (thick: number): FlexPart => ({ id: "roll", template: "COIL", w: [-600, 600], axis: { link: "head", at: [0, 200] },
  wound: { joint: "drop", base: 3000, ratio: -1 }, limits: { coreR: lim(60), thick: lim(thick), loose: lim(0.2, "ratio"), woundMax: lim(3000) } });
const band = (dev: number): FlexPart => ({ id: "drape", template: "BAND", w: [-600, 600], a: { link: "head", at: [0, 120] }, b: { link: "bar", at: [0, 0] },
  limits: { dev: lim(dev), thick: lim(2) } });
const spec = (flex: FlexPart[]): ChainMove => ({ kind: "chain", chain, frame: { originMm: [0, 0, 0], plane: "xz" }, links: { bar: "bar" },
  from: 3000, to: 0, start: { bar: { x: 0, y: -3000, deg: 0 } }, flex });

/** Where the roll's top first reaches z: the wound length L with 200 + R(L) = z. */
const woundAt = (z: number, t: number) => ((z - 200 - t * 1.2) ** 2 - 60 ** 2) * Math.PI / (t * 1.2);

describe("flexible parts as declared envelopes", () => {
  it("a fully wound 2 mm curtain clears the sprinkler and a 50 mm sway clears the fixture: Clear, resting on its limits", () => {
    expect(200 + coilRadius(coil(2) as never, [0, 3000])).toBeLessThan(284);
    const a = checkChainMove(model(299, 75), spec([coil(2), band(50)]), []);
    expect(a.unresolvedEvidence).toEqual([]);
    expect(a.state).toBe("clear");
    expect(a.coverage).toEqual(expect.arrayContaining([{ id: "roll", grade: "outer", reason: "flex-envelope:COIL" }, { id: "drape", grade: "outer", reason: "flex-envelope:BAND" }]));
    expect(a.proof.assumes.map((x) => x.id)).toEqual(expect.arrayContaining(["flex:roll:thick", "flex:roll:woundMax", "flex:drape:dev"]));
  });

  it("a 3 mm curtain may reach the sprinkler once about 2.5 m is wound: Not proven from there, never Blocked", () => {
    const L = woundAt(284, 3);
    expect(L).toBeGreaterThan(2000);
    const a = checkChainMove(model(299, 75), spec([coil(3), band(50)]), []);
    expect(a.state).toBe("not-proven");
    expect(a.contacts).toEqual([]);
    expect(a.unresolvedEvidence).toEqual([{ obstacleId: "sprinkler", reason: "flex-envelope-overlap:COIL", travel: expect.any(Number) }]);
    const travel = a.unresolvedEvidence[0]!.travel;
    expect(travel).toBeLessThanOrEqual(L);
    expect(travel).toBeGreaterThan(L - 10);
    expect(a.prefix.travel).toBe(travel);
  });

  it("a curtain that may sway 70 mm may touch the fixture from the start", () => {
    const a = checkChainMove(model(400, 75), spec([coil(2), band(70)]), []);
    expect(a.state).toBe("not-proven");
    expect(a.unresolvedEvidence[0]).toMatchObject({ obstacleId: "fixture", reason: "flex-envelope-overlap:BAND", travel: 0 });
  });

  it("a missing or invalid limit is Not proven and names the key", () => {
    const noThick = { ...coil(2), limits: { ...(coil(2) as { limits: object }).limits, thick: undefined } } as FlexPart;
    expect(checkChainMove(model(400, 300), spec([noThick]), []).unresolvedEvidence).toEqual([{ obstacleId: "roll", reason: "flex-limit-undeclared:thick", travel: 0 }]);
    const negative = { ...band(50), limits: { dev: lim(-1), thick: lim(2) } } as FlexPart;
    expect(checkChainMove(model(400, 300), spec([negative]), []).unresolvedEvidence[0]).toMatchObject({ reason: "flex-limit-invalid:dev" });
  });

  it("an obstacle the curtain is carried by is not tested, and the answer says so", () => {
    const carried = { ...coil(3), carriedBy: ["sprinkler"] } as FlexPart;
    const a = checkChainMove(model(299, 300), spec([carried]), []);
    expect(a.state).toBe("clear");
    expect(a.proof.assumes.map((x) => x.id)).toContain("flex:roll:carried-by:sprinkler");
  });
});
