/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkModalMove, reachModes, type ModalMove, type ModeGraph } from "../src";
import type { PlanarChain } from "../src/geometry/chain";
import type { PathPiece } from "../src/geometry/path";
import type { ChainMove } from "../src/move-chain";

// The hermetic sliding door of move-mode-switch.test.ts (workshop M017, synthetic), elevation xz.
// SLIDE runs the door's origin to (1000, 2200) on flat rails; DROP lowers it 20 mm down 45° ramps.
// At the switch pose the panel spans x 950…2050, z 100…2140 (closed form).
const R2 = Math.SQRT2, MOUTH = 10 * R2, DOWN = 30 * R2, SWITCH = 7000;
const flat: PlanarChain = {
  ground: "track", driver: "lead", links: [{ id: "track" }, { id: "door" }],
  joints: [
    { id: "lead", kind: "C", a: "track", b: "door", path: [{ kind: "line", from: [-5000, 2200], to: [2100, 2200] }], point: [1000, 0], closure: "form" },
    { id: "trail", kind: "C", a: "track", b: "door", path: [{ kind: "line", from: [-5000, 2150], to: [1100, 2150] }], point: [0, -50], closure: "form" },
  ],
};
const ramp = (x: number, z: number): PathPiece[] => [{ kind: "line", from: [x - 10, z + 10], to: [x + 30, z - 30] }];
const drop: PlanarChain = {
  ground: "track", driver: "lead", links: [{ id: "track" }, { id: "door" }],
  joints: [
    { id: "lead", kind: "C", a: "track", b: "door", path: ramp(2000, 2200), point: [1000, 0], closure: "form" },
    { id: "trail", kind: "C", a: "track", b: "door", path: ramp(1000, 2150), point: [0, -50], closure: "form" },
  ],
};
const frame = { originMm: [0, 0, 0] as const, plane: "xz" as const };
const SLIDE: ChainMove = { kind: "chain", chain: flat, frame, links: { door: "door" }, from: 4500, to: SWITCH, start: { door: { x: -1500, y: 2200, deg: 0 } }, steps: { maxStep: 100 } };
const DROP: ChainMove = { kind: "chain", chain: drop, frame, links: { door: "door" }, from: MOUTH, to: DOWN, start: { door: { x: 1000, y: 2200, deg: 0 } }, steps: { maxStep: 1 } };
const hermetic = (tolMm = 0.5): ModalMove => ({
  kind: "modal", initial: "SLIDE",
  modes: [{ id: "SLIDE", free: ["lead"], move: SLIDE }, { id: "DROP", free: ["lead"], move: DROP }],
  transitions: [{ from: "SLIDE", to: "DROP", guard: { kind: "contact", joint: "lead", at: SWITCH, tolMm } }],
});

const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function model(boxes: Record<string, [number[], number[]]>): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, min: number[], max: number[]) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: min.map((v, i) => (v + max[i]!) / 2), size: min.map((v, i) => max[i]! - v) }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  part("door", [-1550, 0, 100], [-450, 40, 2140]);
  for (const [id, [min, max]] of Object.entries(boxes)) part(id, min, max);
  return { modelId: "hermetic", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const seal = { seal: [[1100, 0, 0], [1900, 40, 75]] as [number[], number[]] };
// A head stop 0.3 mm over the panel's top edge (z 2140) at the switch: the slide passes under it,
// the drop moves away from it, but the switch pose is closer to it than a 0.5 mm tolerance.
const head = { head: [[1500, 0, 2140.3], [2000, 40, 2160]] as [number[], number[]] };

describe("sweeping the hand-over gap", () => {
  it("closed form: the seal (top z 75) is 25 mm below the foot (z 100) at the switch; swept, and said so", () => {
    const a = checkModalMove(model(seal), hermetic(), []);
    expect(a.state).toBe("clear");
    const s = a.transitions[0]!.handover!.swept!;
    expect(s.ok).toBe(true);
    expect(s.clearMm).toBeLessThanOrEqual(25);
    expect(s.clearMm).toBeGreaterThan(25 - 1e-5);
    expect(a.assumes.find((x) => x.id === "mode-contact:SLIDE->DROP")!.statement).toMatch(/no point strays more than the declared 0.5 mm from its SLIDE switch pose/);
    expect(a.assumes.map((x) => x.statement).join(" ")).not.toMatch(/not swept/);
  });

  it("a head stop 0.3 mm away: both runs Clear, but the 0.5 mm sliver isn't, so Not proven (contact-handover-unswept)", () => {
    const a = checkModalMove(model({ ...seal, ...head }), hermetic(0.5), []);
    expect(a.modes.map((m) => [m.id, m.answer?.state])).toEqual([["SLIDE", "clear"], ["DROP", "clear"]]);
    expect(a.transitions[0]!.evidence).toBe("unproven");
    expect(a.reasons).toEqual([{ transition: "SLIDE->DROP", reason: "contact-handover-unswept" }]);
    const s = a.transitions[0]!.handover!.swept!;
    expect(s).toMatchObject({ ok: false });
    expect(s.clearMm).toBeLessThanOrEqual(0.3);
    expect(s.clearMm).toBeGreaterThan(0.3 - 1e-5);
    expect(a.state).toBe("not-proven");
  });

  it("the same head stop with a 0.2 mm lead-in declared: swept by 0.3 mm, Clear", () => {
    const a = checkModalMove(model({ ...seal, ...head }), hermetic(0.2), []);
    expect(a.reasons).toEqual([]);
    expect(a.transitions[0]!.handover!.swept!.ok).toBe(true);
    expect(a.state).toBe("clear");
  });

  it("the graph alone: a certificate whose sweep failed caps at Not proven; one with no sweep keeps the old assumption", () => {
    const g: ModeGraph = { initial: "SLIDE",
      modes: [{ id: "SLIDE", free: ["lead"], start: { joint: "lead", value: 4500 }, end: { joint: "lead", value: SWITCH } }, { id: "DROP", free: ["lead"], start: { joint: "lead", value: MOUTH } }],
      transitions: [{ from: "SLIDE", to: "DROP", guard: { kind: "contact", joint: "lead", at: SWITCH, tolMm: 0.5 } }] };
    const unswept = reachModes(g, new Map([["SLIDE->DROP", { ok: true, gapMm: 0, tolMm: 0.5, detail: "", swept: { ok: false, clearMm: 0.3, detail: "" } }]]));
    expect(unswept.reasons).toEqual([{ transition: "SLIDE->DROP", reason: "contact-handover-unswept" }]);
    expect(reachModes(g, new Map([["SLIDE->DROP", { ok: true, gapMm: 0, tolMm: 0.5, detail: "" }]])).transitions[0]!.handover).toEqual({ gapMm: 0, tolMm: 0.5, detail: "" });
  });
});

describe("bodies in a contact switch are identical in both modes", () => {
  it("a mode drawn at its own start, entered by the handle, can't hand back by contact: the door would be two bodies", () => {
    // DROP is reached by an input guard, so its door is drawn at DROP's start (1000, 2200), while
    // SLIDE draws it at (−1500, 2200). The poses agree at the switch; the bodies don't.
    const spec: ModalMove = { kind: "modal", initial: "SLIDE",
      modes: [{ id: "SLIDE", free: ["lead"], move: SLIDE }, { id: "DROP", free: ["lead"], move: DROP }],
      transitions: [{ from: "SLIDE", to: "DROP", guard: { kind: "input" } }, { from: "DROP", to: "SLIDE", guard: { kind: "contact", joint: "lead", at: MOUTH, enter: SWITCH, tolMm: 0.5 } }] };
    const a = checkModalMove(model(seal), spec, []);
    const t = a.transitions.find((x) => x.from === "DROP")!;
    expect(t.evidence).toBe("unproven");
    expect(t.handover!.detail).toMatch(/identical in both modes: door is drawn at/);
    expect(a.reasons).toContainEqual({ transition: "DROP->SLIDE", reason: "contact-mode-switch" });
    expect(a.state).toBe("not-proven");
  });

  it("two modes that carry different flex parts are refused the same way", () => {
    const band = { id: "seal-strip", template: "BAND" as const, w: [0, 40] as [number, number], a: { link: "door", at: [0, -2100] as [number, number] }, b: { link: "door", at: [1000, -2100] as [number, number] },
      limits: { dev: { value: 1, unit: "mm" as const, source: "test" }, thick: { value: 1, unit: "mm" as const, source: "test" } } };
    const spec = hermetic();
    const a = checkModalMove(model(seal), { ...spec, modes: [spec.modes[0]!, { ...spec.modes[1]!, move: { ...DROP, flex: [band] } }] }, []);
    expect(a.transitions[0]!.handover!.detail).toMatch(/flex parts differ/);
    expect(a.state).toBe("not-proven");
  });
});
