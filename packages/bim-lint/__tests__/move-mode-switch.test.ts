/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { certifyHandover, checkModalMove, reachModes, type ModalMove, type ModeGraph } from "../src";
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import type { PathPiece } from "../src/geometry/path";
import type { ChainMove } from "../src/move-chain";

// A hermetic sliding door (workshop M017, synthetic), in elevation: plane xz, u = x, v = z (mm).
// The door hangs from two rollers: the lead roller at (1000, 0) in the door's frame on a rail at
// z = 2200, the trail roller at (0, −50) on a rail at z = 2150. At the end of its slide each roller
// meets a 45° ramp and the door drops 20 mm onto its seal. One chain can't run that: the corner
// is a kink (track-kink). Two chains can: SLIDE (flat rails) hands over to DROP (ramps).
//
// Closed form. SLIDE: lead arc length s = x + 5000, door origin = (s − 6000, 2200). The ramps
// start where the lead is at x = 2000 (s = 7000): the switch pose is the door at (1000, 2200, 0°).
// DROP: each ramp line starts 10 mm (in x and z) up-left of its mouth, so the mouth is s = 10√2;
// after t = (s − 10√2)/√2 the door sits at (1000 + t, 2200 − t); s = 30√2 is the 20 mm drop.
// The door's foot is at z = 100 on the slide, 80 dropped. A seal 85 tall meets it at t = 15,
// s = 25√2 ≈ 35.355; a seal 75 tall clears by 5.
const R2 = Math.SQRT2, MOUTH = 10 * R2, DOWN = 30 * R2, SWITCH = 7000;
const flat: PlanarChain = {
  ground: "track", driver: "lead", links: [{ id: "track" }, { id: "door" }],
  joints: [
    { id: "lead", kind: "C", a: "track", b: "door", path: [{ kind: "line", from: [-5000, 2200], to: [2100, 2200] }], point: [1000, 0], closure: "form" },
    { id: "trail", kind: "C", a: "track", b: "door", path: [{ kind: "line", from: [-5000, 2150], to: [1100, 2150] }], point: [0, -50], closure: "form" },
  ],
};
const ramp = (x: number, z: number, late = 0): PathPiece[] => [{ kind: "line", from: [x - 10 + late, z + 10], to: [x + 30 + late, z - 30] }];
const drop = (late = 0): PlanarChain => ({
  ground: "track", driver: "lead", links: [{ id: "track" }, { id: "door" }],
  joints: [
    { id: "lead", kind: "C", a: "track", b: "door", path: ramp(2000, 2200, late), point: [1000, 0], closure: "form" },
    { id: "trail", kind: "C", a: "track", b: "door", path: ramp(1000, 2150, late), point: [0, -50], closure: "form" },
  ],
});
const frame = { originMm: [0, 0, 0] as const, plane: "xz" as const };
const SLIDE: ChainMove = { kind: "chain", chain: flat, frame, links: { door: "door" }, from: 4500, to: SWITCH, start: { door: { x: -1500, y: 2200, deg: 0 } }, steps: { maxStep: 100 } };
const DROP = (late = 0): ChainMove => ({ kind: "chain", chain: drop(late), frame, links: { door: "door" }, from: MOUTH, to: DOWN, start: { door: { x: 1000 + late, y: 2200, deg: 0 } }, steps: { maxStep: 1 } });
type Guard = { tolMm?: number; at?: number };
const hermetic = (o: { late?: number; there?: Guard; back?: Guard | null } = {}): ModalMove => ({
  kind: "modal", initial: "SLIDE",
  modes: [{ id: "SLIDE", free: ["lead"], move: SLIDE }, { id: "DROP", free: ["lead"], move: DROP(o.late) }],
  transitions: [
    { from: "SLIDE", to: "DROP", guard: { kind: "contact", joint: "lead", at: o.there?.at ?? SWITCH, ...("tolMm" in (o.there ?? {}) ? { tolMm: o.there!.tolMm } : { tolMm: 0.5 }) } },
    ...(o.back === null ? [] : [{ from: "DROP", to: "SLIDE", guard: { kind: "contact" as const, joint: "lead", at: MOUTH, enter: SWITCH, tolMm: 0.5 } }]),
  ],
});

const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function model(seal: number): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, min: number[], max: number[]) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: min.map((v, i) => (v + max[i]!) / 2), size: min.map((v, i) => max[i]! - v) }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  // The door as drawn at the start of SLIDE: frame origin (−1500, 2200); panel x −50…1050, z −2100…−60 in its frame.
  part("door", [-1550, 0, 100], [-450, 40, 2140]);
  part("seal", [1100, 0, 0], [1900, 40, seal]);
  return { modelId: "hermetic", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}

describe("a contact-mode switch hands off into a mode graph", () => {
  it("before: one chain through the corner is refused (track-kink)", () => {
    const corner: PathPiece[] = [{ kind: "line", from: [-5000, 2200], to: [2000, 2200] }, { kind: "line", from: [2000, 2200], to: [2030, 2170] }];
    const one: PlanarChain = { ...flat, joints: flat.joints.map((j) => (j.id === "lead" ? { ...j, path: corner } : j)) };
    expect(certifyChain(one, { from: 4500, to: 7020, start: SLIDE.start })).toMatchObject({ state: "not-proven", reason: "track-kink" });
  });

  it("the hand-over certificate: both chains close at the switch pose (1000, 2200, 0°) to within a nanometre", () => {
    const h = certifyHandover({ chain: flat, run: { from: 4500, to: SWITCH, start: SLIDE.start, maxStep: 100 }, at: SWITCH },
      { chain: drop(), run: { from: MOUTH, to: DOWN, start: DROP().start, maxStep: 1 }, at: MOUTH }, { door: 2400 }, 0.5);
    expect(h.ok).toBe(true);
    expect(h.gapMm).toBeLessThan(1e-6);
    // The return trip: DROP's start (the tight run inside its first box) to SLIDE's end.
    const back = certifyHandover({ chain: drop(), run: { from: MOUTH, to: DOWN, start: DROP().start, maxStep: 1 }, at: MOUTH },
      { chain: flat, run: { from: 4500, to: SWITCH, start: SLIDE.start, maxStep: 100 }, at: SWITCH }, { door: 2400 }, 0.5);
    expect(back.ok).toBe(true);
    expect(back.gapMm).toBeLessThan(1e-6);
  });

  it("a ramp set 0.8 mm late: the gap is 0.8 by hand, so a 0.5 tolerance fails and a 1.0 passes", () => {
    const side = (late: number) => ({ chain: drop(late), run: { from: MOUTH, to: DOWN, start: DROP(late).start, maxStep: 1 }, at: MOUTH });
    const a = { chain: flat, run: { from: 4500, to: SWITCH, start: SLIDE.start, maxStep: 100 }, at: SWITCH };
    const tight = certifyHandover(a, side(0.8), { door: 2400 }, 0.5), loose = certifyHandover(a, side(0.8), { door: 2400 }, 1);
    expect(tight.ok).toBe(false);
    expect(tight.gapMm).toBeGreaterThanOrEqual(0.8);
    expect(tight.gapMm).toBeLessThan(0.8 + 1e-6);
    expect(loose).toMatchObject({ ok: true });
  });

  it("no declared tolerance is never a silent zero; a switch value that isn't the run's end isn't one", () => {
    const a = { chain: flat, run: { from: 4500, to: SWITCH, start: SLIDE.start }, at: SWITCH };
    const b = { chain: drop(), run: { from: MOUTH, to: DOWN, start: DROP().start }, at: MOUTH };
    expect(certifyHandover(a, b, { door: 2400 }, undefined)).toMatchObject({ ok: false, gapMm: Infinity });
    expect(certifyHandover({ ...a, at: 6999 }, b, { door: 2400 }, 0.5)).toMatchObject({ ok: false });
  });

  it("the graph alone, without a certificate, keeps contact-mode-switch (Not proven)", () => {
    const g: ModeGraph = { initial: "SLIDE",
      modes: [{ id: "SLIDE", free: ["lead"], start: { joint: "lead", value: 4500 }, end: { joint: "lead", value: SWITCH } }, { id: "DROP", free: ["lead"], start: { joint: "lead", value: MOUTH } }],
      transitions: [{ from: "SLIDE", to: "DROP", guard: { kind: "contact", joint: "lead", at: SWITCH, tolMm: 0.5 } }] };
    expect(reachModes(g).reasons).toEqual([{ transition: "SLIDE->DROP", reason: "contact-mode-switch" }]);
    expect(reachModes(g, new Map([["SLIDE->DROP", { ok: true, gapMm: 0, tolMm: 0.5, detail: "" }]])).reasons).toEqual([]);
  });
});

describe("the hermetic door through its switch", () => {
  it("a seal 85 tall: Clear on the slide, Blocked in the drop where the foot meets it at s = 25√2", () => {
    const a = checkModalMove(model(85), hermetic(), []);
    expect(a.transitions.map((t) => [t.from, t.to, t.evidence])).toEqual([["SLIDE", "DROP", "proven"], ["DROP", "SLIDE", "proven"]]);
    expect(a.modes.map((m) => [m.id, m.answer?.state])).toEqual([["SLIDE", "clear"], ["DROP", "blocked"]]);
    const [lo, hi] = a.modes[1]!.answer!.firstContact!.at;
    expect(Math.min(lo, hi)).toBeLessThanOrEqual(25 * R2);
    expect(Math.max(lo, hi)).toBeGreaterThanOrEqual(25 * R2);
    expect(Math.max(lo, hi) - Math.min(lo, hi)).toBeLessThan(1);
    expect(a.state).toBe("blocked");
  });

  it("a seal 75 tall: Clear through the switch, resting on the proven hand-overs", () => {
    const a = checkModalMove(model(75), hermetic(), []);
    expect(a.modes.map((m) => [m.id, m.answer?.state])).toEqual([["SLIDE", "clear"], ["DROP", "clear"]]);
    expect(a.reasons).toEqual([]);
    expect(a.state).toBe("clear");
    expect(a.assumes.map((x) => x.id)).toEqual(["parts-drawn-at-from", "mode-contact:SLIDE->DROP", "mode-contact:DROP->SLIDE"]);
  });

  it("stays Not proven with the existing reasons: no tolerance, a late ramp, a switch off the run's end", () => {
    const none = checkModalMove(model(75), hermetic({ there: { tolMm: undefined } }), []);
    expect(none.state).toBe("not-proven");
    expect(none.reasons).toEqual([{ transition: "SLIDE->DROP", reason: "contact-mode-switch" }]);
    const late = checkModalMove(model(75), hermetic({ late: 0.8, back: null }), []);
    expect(late.state).toBe("not-proven");
    expect(late.transitions[0]!.handover!.gapMm).toBeGreaterThanOrEqual(0.8);
    expect(late.reasons).toEqual([{ transition: "SLIDE->DROP", reason: "contact-mode-switch" }]);
    const off = checkModalMove(model(75), hermetic({ there: { at: 6999, tolMm: 0.5 } }), []);
    expect(off.reasons).toContainEqual({ transition: "SLIDE->DROP", reason: "guard-pose-unproven" });
    expect(off.state).toBe("not-proven");
  });

  it("the dropped mode's door is drawn where SLIDE started, not at the switch", () => {
    // A post at x 2060…2100 is past the slid door (right edge 2050) but in the drop's +20 mm reach.
    const m = model(75);
    const post = row("post-type", "part_type", { definition: { familyName: "Box", typeName: "post", category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: [2080, 20, 1000], size: [40, 40, 1000] }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } });
    const withPost: ModelState = { ...m, elements: { ...m.elements, "post-type": post, post: row("post", "part", { typeId: "post-type", levelId: "floor", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: "post" }) } };
    const a = checkModalMove(withPost, hermetic(), []);
    expect(a.modes.map((m) => [m.id, m.answer?.state])).toEqual([["SLIDE", "clear"], ["DROP", "blocked"]]);
    // Right edge 2050 + t meets 2060 at t = 10: s = 20√2.
    const [lo, hi] = a.modes[1]!.answer!.firstContact!.at;
    expect(Math.min(lo, hi)).toBeLessThanOrEqual(20 * R2);
    expect(Math.max(lo, hi)).toBeGreaterThanOrEqual(20 * R2);
  });
});
