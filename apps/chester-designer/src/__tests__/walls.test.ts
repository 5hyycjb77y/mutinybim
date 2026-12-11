// Which walls carry load (design-level) and the beam that replaces one. Pure modules, a made-up house.
import { callWalls, wallName, JOIST_REACH, type PlanRoom, type PlanWall } from "../walls";
import { sizeBeam, DEFAULT_LOADS, SECTIONS } from "../beam";

// A 12 m × 10 m box (short way north–south), a garage hung off the south, and a few inside walls.
const W = (id: string, x0: number, y0: number, x1: number, y1: number, height = 2.44, thickness = 0.114): PlanWall => ({ id, from: { x: x0, y: y0 }, to: { x: x1, y: y1 }, thickness, height });
const shell = [W("s", 0, 0, 12, 0, 2.44, 0.15), W("e", 12, 0, 12, 10, 2.44, 0.15), W("n", 12, 10, 0, 10, 2.44, 0.15), W("w", 0, 10, 0, 0, 2.44, 0.15)];
const garage = [W("gw", 0, 0, 0, -6, 2.44, 0.15), W("gs", 0, -6, 6, -6, 2.44, 0.15), W("ge", 6, -6, 6, 0, 2.44, 0.15)];
const R = (id: string, name: string, x0: number, y0: number, x1: number, y1: number): PlanRoom => ({ id, name, outline: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] });
const rooms = [R("a", "Kitchen", 0, 0, 6, 5), R("b", "Family", 0, 5, 6, 10), R("c", "Living", 6, 0, 12, 10), R("g", "Garage", 0, -6, 6, 0)];
const mid = W("mid", 0, 5, 6, 5);          // across the joists, in the middle: holds them up
const ns = W("ns", 6, 0, 6, 10);           // along the joists
const call = (walls: PlanWall[], framing: "joists" | "trusses" = "joists", extra: PlanWall[] = []) => new Map(callWalls(walls, rooms, framing, extra).map(c => [c.id, c]));

describe("which walls carry load", () => {
  test("joists run the short way; a wall across them near mid-span is likely bearing, with the strip it carries", () => {
    const c = call([...shell, ...garage, mid, ns]).get("mid")!;
    expect(c.joists).toBe("north–south");
    expect(c.verdict).toBe("likely");
    expect(c.without).toBeCloseTo(10, 5);
    expect(c.tributary).toBeCloseTo(5, 5);
    expect(c.why).toMatch(/span 33 ft/);
    expect(wallName(c.rooms)).toBe("the wall between the family and the kitchen");
  });
  test("a wall the joists run alongside is not bearing", () => {
    expect(call([...shell, ...garage, mid, ns]).get("ns")!.verdict).toBe("unlikely");
  });
  test("outside walls are outside, and so is the house wall facing the garage", () => {
    const calls = call([...shell, ...garage, mid, ns]);
    for (const id of ["s", "e", "n", "w"]) expect(calls.get(id)!.verdict).toBe("outside");
  });
  test("with another wall close by holding the joists, it only may carry some", () => {
    const near = W("near", 0, 7, 6, 7), n2 = W("n2", 0, 9, 6, 9); // 2 m to 'mid' and 2 m to 'n2': inside a 2×6's reach
    const c = call([...shell, mid, near, n2]).get("near")!;
    expect(c.without).toBeLessThan(JOIST_REACH);
    expect(c.verdict).toBe("maybe");
  });
  test("a short box: the joists reach on their own", () => {
    const small = [W("s", 0, 0, 6, 0), W("e", 6, 0, 6, 4), W("n", 6, 4, 0, 4), W("w", 0, 4, 0, 0), W("x", 0, 2, 6, 2)];
    const c = callWalls(small, [R("a", "Den", 0, 0, 6, 4)]).find(c => c.id === "x")!;
    expect(c.verdict).toBe("unlikely");
    expect(c.why).toMatch(/reach the outside walls on their own/);
  });
  test("trusses: inside walls carry little or nothing", () => {
    expect(call([...shell, ...garage, mid], "trusses").get("mid")!.verdict).toBe("unlikely");
  });
  test("low walls, short stubs and walled-in chases", () => {
    const low = W("low", 7, 2, 10, 2, 0.6), stub = W("stub", 3, 5, 3, 5.5);
    const chase = [W("c1", 8, 8, 9, 8), W("c2", 9, 8, 9, 9), W("c3", 9, 9, 8, 9), W("c4", 8, 9, 8, 8)];
    // Rooms only on the west half: the chase sits in no room, walled in all round, so it isn't outdoors.
    const calls = new Map(callWalls([...shell, low, stub, ...chase], rooms.slice(0, 2)).map(c => [c.id, c]));
    expect(calls.get("low")!.verdict).toBe("unlikely");
    expect(calls.get("stub")!.verdict).toBe("unlikely");
    for (const id of ["c1", "c2", "c3", "c4"]) expect(calls.get(id)!.verdict).not.toBe("outside");
  });
  test("a wall that is gone can be called against the rest", () => {
    const c = call([...shell, ...garage], "joists", [mid]).get("mid")!;
    expect(c.verdict).toBe("likely");
  });
});

describe("the beam that replaces it", () => {
  test("loads and statics: w = (snow + dead) × strip, M = wL²/8 from simpleBeam", () => {
    const b = sizeBeam(10 * 0.3048, 16 * 0.3048);
    expect(b.plf).toBeCloseTo((DEFAULT_LOADS.snowPsf + DEFAULT_LOADS.deadPsf) * 16, 6);
    expect(b.momentLbFt).toBeCloseTo((b.plf * 10 ** 2) / 8, 3);
    expect(b.endLb).toBeCloseTo((b.plf * 10) / 2, 3);
  });
  test("picks the cheapest common beam that passes bending, shear and both deflection limits", () => {
    const b = sizeBeam(3.17, 5.01);
    expect(b.pick?.section.short).toBe("3½ × 11⅞ LVL");
    expect(b.pick!.moment).toBeLessThanOrEqual(1);
    expect(b.pick!.deflection).toBeLessThanOrEqual(1);
    for (const t of b.tried) if (SECTIONS.indexOf(t.section) < SECTIONS.indexOf(b.pick!.section)) expect(t.ok).toBe(false);
    expect(b.ballpark).toBeGreaterThan(0);
  });
  test("a light, short opening gets sawn lumber", () => {
    expect(sizeBeam(1.2, 1.5).pick?.section.key).toMatch(/^spf-/);
  });
  test("more snow, a bigger beam", () => {
    const light = sizeBeam(3.17, 5.01, { snowPsf: 20, deadPsf: 15 }), heavy = sizeBeam(3.17, 5.01, { snowPsf: 80, deadPsf: 25 });
    expect(SECTIONS.indexOf(heavy.pick!.section)).toBeGreaterThan(SECTIONS.indexOf(light.pick!.section));
  });
  test("too far for any beam on the list: no pick, no price", () => {
    const b = sizeBeam(12, 8);
    expect(b.pick).toBeUndefined();
    expect(b.ballpark).toBeUndefined();
  });
});
