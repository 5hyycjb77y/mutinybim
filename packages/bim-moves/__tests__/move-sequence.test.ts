/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSequenceMove, checkSequenceWitness, type SequenceMove, type SequenceWitness } from "../src";
import type { ChainMove } from "../src/move-chain";

// A fire station bay in section (plane xz: u = x out of the bay, v = z up; mm). Synthetic.
// The bay door is a canopy door hung from a hinge at (25, 3000) over the opening: a 50 mm panel,
// x 0…50, z 100…3000, that swings outward and up by θ (0° hanging, 90° level under the header).
// The engine is a box x −8000…−500, z 300…2800, and pulls out along x by s.
// Closed forms:
//  - door hanging, engine pulling out: its front x −500 + s meets the panel's face x 0 at s = 500;
//  - door level (θ = 90°): its underside is z 2975, above the roof (2800): the engine passes under;
//  - closing on an engine pulled out only 3000 (front x 2500): the panel's underside
//    (local lx = −25) meets the roof's front corner (2500, 2800), (2475, −200) from the hinge, when
//    2475 cos θ − 200 sin θ = −25: θ = acos(−25/R) − atan(200/2475), R = √(2475² + 200²) ≈ 85.957°.
const frame = { originMm: [0, 0, 0] as const, plane: "xz" as const };
const door = (from: number, to: number): ChainMove => ({ kind: "chain", frame, links: { door: "door" }, from, to,
  chain: { ground: "bay", driver: "hinge", links: [{ id: "bay" }, { id: "door" }], joints: [{ id: "hinge", kind: "R", a: "bay", b: "door", at: { a: [25, 3000], b: [0, 0] } }] },
  start: { door: { x: 25, y: 3000, deg: from } }, steps: { maxStep: 5 } });
const engine = (to: number): ChainMove => ({ kind: "chain", frame, links: { engine: "engine" }, from: 0, to,
  chain: { ground: "bay", driver: "out", links: [{ id: "bay" }, { id: "engine" }], joints: [{ id: "out", kind: "P", a: "bay", b: "engine", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] }] },
  start: { engine: { x: 0, y: 0, deg: 0 } } });
const OPEN = { id: "open", move: door(0, 90) }, OUT = { id: "out", move: engine(12000) }, CLOSE = { id: "close", move: door(90, 0) };
const callout = (steps: SequenceMove["steps"], tolMm: number | null = 0.5): SequenceMove => ({ kind: "sequence", steps, ...(tolMm === null ? {} : { tolMm }) });

const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function station(): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, min: number[], max: number[]) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: min.map((v, i) => (v + max[i]!) / 2), size: min.map((v, i) => max[i]! - v) }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  part("door", [0, 0, 100], [50, 2500, 3000]);
  part("engine", [-8000, 0, 300], [-500, 2500, 2800]);
  return { modelId: "station", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const CLOSE_HITS = (Math.acos(-25 / Math.hypot(2475, 200)) - Math.atan2(200, 2475)) * 180 / Math.PI;

describe("a fire station callout as a sequence", () => {
  it("open, pull out, close: every step Clear, the door handed off within 10 nm, the witness re-checks", () => {
    const a = checkSequenceMove(station(), callout([OPEN, OUT, CLOSE]), []);
    expect(a.steps.map((s) => [s.id, s.answer?.state])).toEqual([["open", "clear"], ["out", "clear"], ["close", "clear"]]);
    expect(a.steps.map((s) => s.held)).toEqual([[], [{ part: "door", from: "open" }], [{ part: "engine", from: "out" }]]);
    expect(a.handoffs).toHaveLength(1);
    expect(a.handoffs[0]).toMatchObject({ part: "door", from: "open", to: "close", ok: true });
    expect(a.handoffs[0]!.gapMm).toBeLessThan(1e-5);
    expect(a.reasons).toEqual([]);
    expect(a.state).toBe("clear");
    expect(a.assumes.map((x) => x.id)).toEqual(expect.arrayContaining(["sequence-one-step-at-a-time", "sequence-handoff:open->close:door"]));
    expect(checkSequenceWitness(a.witness)).toEqual({ ok: true, steps: 3, handoffs: 1 });
    expect(checkSequenceWitness(JSON.parse(JSON.stringify(a.witness)) as SequenceWitness)).toEqual({ ok: true, steps: 3, handoffs: 1 });
  });

  it("wrong order, out before open: the engine meets the hanging door at s = 500 (Blocked); later steps not reached", () => {
    const a = checkSequenceMove(station(), callout([OUT, OPEN, CLOSE]), []);
    const out = a.steps[0]!.answer!;
    expect(out.state).toBe("blocked");
    const [lo, hi] = out.firstContact!.at;
    expect(Math.min(lo, hi)).toBeLessThanOrEqual(500);
    expect(Math.max(lo, hi)).toBeGreaterThanOrEqual(500);
    expect(out.firstContact!.obstacleId).toBe("door");
    expect(a.steps.slice(1).map((s) => s.answer)).toEqual([null, null]);
    expect(a.reasons).toEqual([{ step: "open", reason: "step-not-reached" }, { step: "close", reason: "step-not-reached" }]);
    expect(a.state).toBe("blocked");
    expect(checkSequenceWitness(a.witness)).toMatchObject({ ok: true, steps: 1 });
  });

  it(`closing on an engine pulled out only 3000: Blocked by the held engine at θ ≈ ${CLOSE_HITS.toFixed(3)}°`, () => {
    expect(CLOSE_HITS).toBeCloseTo(85.957, 2);
    const a = checkSequenceMove(station(), callout([OPEN, { id: "out", move: engine(3000) }, CLOSE]), []);
    const close = a.steps[2]!.answer!;
    expect(close.state).toBe("blocked");
    expect(close.firstContact!.obstacleId).toBe("engine");
    const [lo, hi] = close.firstContact!.at;
    expect(Math.min(lo, hi)).toBeLessThanOrEqual(CLOSE_HITS);
    expect(Math.max(lo, hi)).toBeGreaterThanOrEqual(CLOSE_HITS);
    expect(Math.abs(hi - lo)).toBeLessThan(1);
    expect(a.state).toBe("blocked");
    expect(checkSequenceWitness(a.witness)).toMatchObject({ ok: true });
  });

  it("the same door's model position doesn't stop the engine once the door is open (it is held, not drawn)", () => {
    // Without the held scene the engine would hit the door where the model draws it (s = 500).
    const a = checkSequenceMove(station(), callout([OPEN, OUT]), []);
    expect(a.steps[1]!.answer!.state).toBe("clear");
  });

  it("no hand-off tolerance declared: every step Clear, but Not proven (sequence-handoff-unproven)", () => {
    const a = checkSequenceMove(station(), callout([OPEN, OUT, CLOSE], null), []);
    expect(a.steps.map((s) => s.answer?.state)).toEqual(["clear", "clear", "clear"]);
    expect(a.reasons).toEqual([{ step: "close", reason: "sequence-handoff-unproven", detail: "no hand-off tolerance declared (tolMm)" }]);
    expect(a.state).toBe("not-proven");
    expect(checkSequenceWitness(a.witness)).toMatchObject({ ok: true });
  });

  it("a door that closes from where it never got to (starts at 80°): the hand-off gap is 10° × reach, refused", () => {
    const a = checkSequenceMove(station(), callout([OPEN, OUT, { id: "close", move: door(80, 0) }]), []);
    // 10° of a 2900.1 mm reach: about 506 mm.
    expect(a.handoffs[0]!.ok).toBe(false);
    expect(a.handoffs[0]!.gapMm).toBeGreaterThan(Math.hypot(25, 2900) * 10 * Math.PI / 180);
    expect(a.state).toBe("not-proven");
  });

  it("the checker catches a doctored witness: a held part's step, a hand-off gap, the order, a step's state", () => {
    const w = checkSequenceMove(station(), callout([OPEN, OUT, CLOSE]), []).witness;
    expect(checkSequenceWitness({ ...w, held: w.held.map((h) => ({ ...h, from: "close" })) })).toMatchObject({ ok: false, reason: "held" });
    expect(checkSequenceWitness({ ...w, held: w.held.slice(1) })).toMatchObject({ ok: false, reason: "held" });
    expect(checkSequenceWitness({ ...w, handoffs: w.handoffs.map((h) => ({ ...h, gapMm: 0 })) })).toMatchObject({ ok: false, reason: "handoff-gap" });
    expect(checkSequenceWitness({ ...w, handoffs: w.handoffs.map((h) => ({ ...h, tolMm: 1e-12 })) })).toMatchObject({ ok: false, reason: "handoff-gap" });
    expect(checkSequenceWitness({ ...w, steps: [w.steps[1]!, w.steps[0]!, w.steps[2]!] })).toMatchObject({ ok: false });
    expect(checkSequenceWitness({ ...w, state: "blocked" })).toMatchObject({ ok: false, reason: "state" });
    const s0 = w.steps[0]!;
    expect(checkSequenceWitness({ ...w, steps: [{ ...s0, witness: { ...s0.witness!, certifiedTo: 45 } }, ...w.steps.slice(1)] })).toMatchObject({ ok: false, reason: "step-witness" });
    const st = w.handoffs[0]!.start!;
    expect(checkSequenceWitness({ ...w, handoffs: [{ ...w.handoffs[0]!, start: { ...st, u: st.u.map((v) => [v[0] + 1, v[1] + 1] as const) } }] })).toMatchObject({ ok: false, reason: "handoff-start" });
  });
});
