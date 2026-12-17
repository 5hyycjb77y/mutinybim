/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkModalMove, modeAssumptions, reachModes, type GuardBound, type ModalMove, type ModeGraph } from "../src";
import type { ChainMove } from "../src/move-chain";

// Lifted guard parameters: "the engine may pull out once the bay door is at least θ* open", where
// θ* is only known to lie in an interval (a limit switch's spread). Section through the bay (plane
// xz): a canopy door hinged at (25, 3000), 2900 long, 0° hanging, 90° level outside; the engine's
// roof at 2800 pulls out along +x under it. The door's lower edge is at 3000 − 2900·cos θ (plus the
// panel's half-thickness), so the roof clears it only beyond about 86.4°. Synthetic station.
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function model(): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, min: number[], max: number[]) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: min.map((v, i) => (v + max[i]!) / 2), size: min.map((v, i) => max[i]! - v) }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  part("door", [0, 0, 100], [50, 4000, 3000]);
  part("engine", [-8000, 500, 300], [-500, 3500, 2800]);
  return { modelId: "bay", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const frame = { originMm: [0, 0, 0] as [number, number, number], plane: "xz" as const };
const hingeJoint = { id: "hinge", kind: "R" as const, a: "bay", b: "door", at: { a: [25, 3000] as [number, number], b: [0, 0] as [number, number] } };
const doorUp: ChainMove = { kind: "chain", chain: { ground: "bay", driver: "hinge", links: [{ id: "bay" }, { id: "door" }], joints: [hingeJoint] },
  frame, links: { door: "door" }, from: 0, to: 90, start: { door: { x: 25, y: 3000, deg: 0 } } };
/** The engine pulls out 12 m with the door held where the switch left it. */
const driveOut = (startDeg: number): ChainMove => ({ kind: "chain",
  chain: { ground: "bay", driver: "out", links: [{ id: "bay" }, { id: "door" }, { id: "engine" }],
    joints: [hingeJoint, { id: "out", kind: "P", a: "bay", b: "engine", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] }] },
  frame, links: { door: "door", engine: "engine" }, from: 0, to: 12000,
  start: { door: { x: 25, y: 3000, deg: startDeg }, engine: { x: 0, y: 0, deg: 0 } },
  drawn: { door: { x: 25, y: 3000, deg: 0 }, engine: { x: 0, y: 0, deg: 0 } },
  selfContact: { pairs: [["door", "engine"]] }, steps: { maxStep: 500 } });
const bay = (lo: GuardBound, params?: ModalMove["params"], startDeg = 88): ModalMove => ({
  kind: "modal", initial: "DOOR", ...(params ? { params } : {}),
  modes: [{ id: "DOOR", free: ["hinge"], move: doorUp }, { id: "DRIVE", free: ["out"], move: driveOut(startDeg) }],
  transitions: [{ from: "DOOR", to: "DRIVE", guard: { kind: "pose", joint: "hinge", within: [lo, 90] } }],
});

describe("lifted guard parameters", () => {
  it("the graph alone: may-fire set, cut to the source's run, the parameter listed once for two switches", () => {
    const g: ModeGraph = { initial: "DOOR", params: { up: [85, 88] },
      modes: [{ id: "DOOR", free: ["hinge"], start: { joint: "hinge", value: 0 }, end: { joint: "hinge", value: 87 } }, { id: "DRIVE", free: ["out"] }, { id: "BACK", free: ["out"] }],
      transitions: [{ from: "DOOR", to: "DRIVE", guard: { kind: "pose", joint: "hinge", within: [{ param: "up" }, 90] } },
        { from: "DOOR", to: "BACK", guard: { kind: "pose", joint: "hinge", within: [{ param: "up" }, [89, 91]] } }] };
    const r = reachModes(g);
    expect(r.reasons).toEqual([]);
    expect(r.transitions.map((t) => [t.evidence, t.lifted?.mayFire, t.lifted?.carried])).toEqual([["proven", [85, 90], [85, 87]], ["proven", [85, 91], [85, 87]]]);
    const a = modeAssumptions(r);
    expect(a.map((x) => x.id)).toEqual(["guard-param:up", "mode-lifted:DOOR->DRIVE", "mode-lifted:DOOR->BACK"]);
    expect(a[0]!.statement).toBe("Guard parameter up is any value in [85, 88] (declared); each switch DOOR->DRIVE, DOOR->BACK is proven for every one of them, each on its own.");
  });
  it("an undeclared parameter, an empty interval, or a guard the source never reaches fails closed", () => {
    const base: ModeGraph = { initial: "DOOR", modes: [{ id: "DOOR", free: ["hinge"], start: { joint: "hinge", value: 0 }, end: { joint: "hinge", value: 90 } }, { id: "DRIVE", free: ["out"] }],
      transitions: [{ from: "DOOR", to: "DRIVE", guard: { kind: "pose", joint: "hinge", within: [{ param: "up" }, 90] } }] };
    expect(reachModes(base).reasons).toEqual([{ transition: "DOOR->DRIVE", reason: "guard-param-unknown" }]);
    expect(reachModes({ ...base, params: { up: [88, 85] } }).reasons).toEqual([{ transition: "DOOR->DRIVE", reason: "guard-param-unknown" }]);
    const far: ModeGraph = { ...base, params: { up: [95, 96] }, transitions: [{ from: "DOOR", to: "DRIVE", guard: { kind: "pose", joint: "hinge", within: [{ param: "up" }, 100] } }] };
    expect(reachModes(far).reasons).toEqual([{ transition: "DOOR->DRIVE", reason: "guard-pose-unproven" }]);
  });

  it("a threshold surely past the roof (87–88°): DRIVE is Clear for every admissible door angle", () => {
    const a = checkModalMove(model(), bay({ param: "up" }, { up: [87, 88] }), []);
    console.log(JSON.stringify({ clear: a.modes.map((m) => [m.id, m.answer?.state]), assumes: a.assumes.map((x) => x.id) }));
    expect(a.modes.map((m) => m.answer?.state)).toEqual(["clear", "clear"]);
    expect(a.state).toBe("clear");
    expect(a.transitions[0]!.lifted).toEqual({ joint: "hinge", mayFire: [87, 90], carried: [87, 90], params: { up: [87, 88] } });
    expect(a.assumes.map((x) => x.id)).toEqual(expect.arrayContaining(["guard-param:up", "mode-lifted:DOOR->DRIVE"]));
  });
  it("a threshold anywhere in 85–88°: contact at some admissible angles, not all, so Not proven", () => {
    const a = checkModalMove(model(), bay({ param: "up" }, { up: [85, 88] }, 87.5), []);
    console.log(JSON.stringify({ wide: a.modes.map((m) => [m.id, m.answer?.state, m.answer?.proof.reasons]) }));
    expect(a.modes[1]!.answer!.state).toBe("not-proven");
    expect(a.state).toBe("not-proven");
  });
  it("a door that only opens to 80–80.5° (an interval bound, no name): the roof meets it at every value, Blocked", () => {
    const low: ModalMove = { ...bay(0), modes: [{ id: "DOOR", free: ["hinge"], move: { ...doorUp, to: 80.5 } }, { id: "DRIVE", free: ["out"], move: driveOut(80.25) }],
      transitions: [{ from: "DOOR", to: "DRIVE", guard: { kind: "pose", joint: "hinge", within: [[80, 81], 90] } }] };
    const a = checkModalMove(model(), low, []);
    console.log(JSON.stringify({ low: a.modes.map((m) => [m.id, m.answer?.state, m.answer?.proof.reasons, m.answer?.firstContact]), carried: a.transitions[0]!.lifted }));
    expect(a.transitions[0]!.lifted!.carried).toEqual([80, 80.5]);
    expect(a.state).toBe("blocked");
  });
  it("a plain-number guard is unchanged: nothing carried, DRIVE runs from its own start", () => {
    const a = checkModalMove(model(), bay(87, undefined, 88), []);
    expect(a.transitions[0]!.lifted).toBeUndefined();
    expect(a.transitions[0]!.evidence).toBe("unproven"); // 87 ≤ θ ≤ 90 doesn't hold at DOOR's start (0°)
    expect(a.assumes.some((x) => x.id.startsWith("guard-param") || x.id.startsWith("mode-lifted"))).toBe(false);
  });
  it("a target that can't hold the joint is guard-param-not-carried", () => {
    const free: ModalMove = { ...bay({ param: "up" }, { up: [87, 88] }), modes: [{ id: "DOOR", free: ["hinge"], move: doorUp }, { id: "DRIVE", free: ["out", "hinge"], move: driveOut(88) }] };
    expect(checkModalMove(model(), free, []).reasons).toContainEqual({ transition: "DOOR->DRIVE", reason: "guard-param-not-carried" });
    const twice: ModalMove = { ...bay({ param: "up" }, { up: [87, 88] }), transitions: [...bay({ param: "up" }, { up: [87, 88] }).transitions, { from: "DOOR", to: "DRIVE", guard: { kind: "input" } }] };
    const a = checkModalMove(model(), twice, []);
    expect(a.reasons).toContainEqual({ transition: "DOOR->DRIVE", reason: "guard-param-not-carried" });
    expect(a.state).toBe("not-proven");
  });
});
