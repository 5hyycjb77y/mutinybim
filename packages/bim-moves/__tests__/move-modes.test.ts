/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkModalMove, reachModes, type ModalMove, type ModeGraph } from "../src";
import type { ChainMove } from "../src/move-chain";

// A1–A3 from WORKSHOP-DESIGN/metamorphic-interlocks.md (prototype output reproduced).
const tiltTurn: ModeGraph = {
  initial: "CLOSED",
  modes: [{ id: "CLOSED", free: [] }, { id: "TURN", free: ["turn"], start: { joint: "turn", value: 0 } }, { id: "TILT", free: ["tilt"], start: { joint: "tilt", value: 0 } }],
  transitions: [
    { from: "CLOSED", to: "TURN", guard: { kind: "input", label: "handle side" } },
    { from: "TURN", to: "CLOSED", guard: { kind: "pose", joint: "turn", within: [0, 0.2] } },
    { from: "CLOSED", to: "TILT", guard: { kind: "input", label: "handle up" } },
    { from: "TILT", to: "CLOSED", guard: { kind: "pose", joint: "tilt", within: [-0.2, 0] } },
  ],
};
const misop: ModeGraph = { ...tiltTurn, transitions: [...tiltTurn.transitions, { from: "TURN", to: "TILT", guard: { kind: "input", label: "handle up" } }] };

describe("mode graphs", () => {
  it("A1: the handle lock routes every switch through CLOSED; only the handle is assumed", () => {
    const r = reachModes(tiltTurn);
    expect(r.reachable).toEqual(["CLOSED", "TURN", "TILT"]);
    expect(r.reasons).toEqual([{ transition: "CLOSED->TURN", reason: "guard-input-assumed-may-fire" }, { transition: "CLOSED->TILT", reason: "guard-input-assumed-may-fire" }]);
    expect(r.transitions.filter((t) => t.guard === "pose").map((t) => t.evidence)).toEqual(["proven", "proven"]);
  });
  it("A2: a handle that allows TURN to TILT frees both hinges at once: mode-switch-without-pose-guard", () => {
    expect(reachModes(misop).reasons).toContainEqual({ transition: "TURN->TILT", reason: "mode-switch-without-pose-guard" });
  });
  it("A3: a breakout slider switches on force anywhere along its slide", () => {
    const r = reachModes({ initial: "SLIDE", modes: [{ id: "SLIDE", free: ["s"] }, { id: "BREAKOUT", free: ["theta"] }],
      transitions: [{ from: "SLIDE", to: "BREAKOUT", guard: { kind: "force" } }] });
    expect(r.reasons).toEqual([{ transition: "SLIDE->BREAKOUT", reason: "guard-force-assumed-may-fire" }, { transition: "SLIDE->BREAKOUT", reason: "mode-switch-without-pose-guard" }]);
  });
  it("a pose guard that isn't the source mode's own start pose is unproven", () => {
    const off: ModeGraph = { ...tiltTurn, transitions: tiltTurn.transitions.map((t) => (t.from === "TURN" ? { ...t, guard: { kind: "pose" as const, joint: "turn", within: [10, 20] as const } } : t)) };
    expect(reachModes(off).reasons).toContainEqual({ transition: "TURN->CLOSED", reason: "guard-pose-unproven" });
  });
});

// A tilt-and-turn sash, 800 wide (x), 60 thick (y, room side +y), 1200 tall (z), hinged at x = 0
// for TURN (plan, plane xy) and at z = 0 for TILT (section, plane yz). Synthetic.
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function model(boxes: Record<string, { min: number[]; max: number[] }>): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, min: number[], max: number[]) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: min.map((v, i) => (v + max[i]!) / 2), size: min.map((v, i) => max[i]! - v) }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  part("sash", [0, 0, 0], [800, 60, 1200]);
  for (const [id, b] of Object.entries(boxes)) part(id, b.min, b.max);
  return { modelId: "window", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const hinge = (id: string): ChainMove["chain"] => ({ ground: "frame", driver: id, links: [{ id: "frame" }, { id: "sash" }], joints: [{ id, kind: "R", a: "frame", b: "sash", at: { a: [0, 0], b: [0, 0] } }] });
const turn = (to = 90): ChainMove => ({ kind: "chain", chain: hinge("turn"), frame: { originMm: [0, 0, 0], plane: "xy" }, links: { sash: "sash" }, from: 0, to, start: { sash: { x: 0, y: 0, deg: 0 } } });
// In section (u = y, v = z) tilting inward turns the sash by −τ.
const tilt = (deg: number): ChainMove => ({ kind: "chain", chain: hinge("tilt"), frame: { originMm: [0, 0, 0], plane: "yz" }, links: { sash: "sash" }, from: 0, to: -deg, start: { sash: { x: 0, y: 0, deg: 0 } } });
const window = (tiltDeg: number, graph = tiltTurn): ModalMove => ({
  kind: "modal", initial: graph.initial, transitions: graph.transitions,
  modes: [{ id: "CLOSED", free: [] }, { id: "TURN", free: ["turn"], move: turn() }, { id: "TILT", free: ["tilt"], move: tilt(tiltDeg) }],
});
// A blind bracket 150–250 mm in front of the glass near the head, over the sash's last 8 mm from the side hinge but
// beyond the turning sash's reach: corner radius √(800² + 60²) ≈ 802.2 < √(792² + 150²) ≈ 806.1.
const blind = { min: [792, 150, 1050], max: [900, 250, 1300] };
// The tilting sash's room-face top corner reaches y = 150 when 60 cos τ + 1200 sin τ = 150.
const tiltHits = (() => { let lo = 0, hi = 10; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2, d = m * Math.PI / 180; if (60 * Math.cos(d) + 1200 * Math.sin(d) < 150) lo = m; else hi = m; } return lo; })();

describe("a tilt-and-turn window", () => {
  it("tilting to 8° meets the blind bracket (Blocked, bracketed); the window as a whole is Blocked", () => {
    expect(tiltHits).toBeCloseTo(4.29, 1);
    const a = checkModalMove(model({ blind }), window(8), []);
    const t = a.modes.find((m) => m.id === "TILT")!.answer!;
    expect(t.state).toBe("blocked");
    const [lo, hi] = t.firstContact!.at;
    expect(Math.min(-lo, -hi)).toBeLessThanOrEqual(tiltHits);
    expect(Math.max(-lo, -hi)).toBeGreaterThanOrEqual(tiltHits);
    expect(a.modes.find((m) => m.id === "TURN")!.answer!.state).toBe("clear");
    expect(a.state).toBe("blocked");
  });
  it("a stay that stops the tilt at 4° makes every mode Clear, resting on the handle being free to choose", () => {
    const a = checkModalMove(model({ blind }), window(4), []);
    expect(a.modes.map((m) => [m.id, m.answer?.state ?? "rest"])).toEqual([["CLOSED", "rest"], ["TURN", "clear"], ["TILT", "clear"]]);
    expect(a.state).toBe("clear");
    expect(a.assumes.map((x) => x.id)).toEqual(["parts-drawn-at-from", "mode-input:CLOSED->TURN", "mode-input:CLOSED->TILT"]);
  });
  it("a handle without the misoperation lock is Not proven even when each mode clears on its own", () => {
    const a = checkModalMove(model({ blind }), window(4, misop), []);
    expect(a.modes.filter((m) => m.answer).every((m) => m.answer!.state === "clear")).toBe(true);
    expect(a.state).toBe("not-proven");
    expect(a.reasons).toContainEqual({ transition: "TURN->TILT", reason: "mode-switch-without-pose-guard" });
  });
  it("a cupboard in the turning sash's sweep blocks TURN; an unreachable mode is never checked", () => {
    const cupboard = { min: [100, 500, 0], max: [300, 700, 2000] };
    expect(checkModalMove(model({ cupboard }), window(4), []).state).toBe("blocked");
    const tiltOnly: ModalMove = { ...window(4), transitions: tiltTurn.transitions.filter((t) => !t.to.includes("TURN") && !t.from.includes("TURN")) };
    const a = checkModalMove(model({ cupboard }), tiltOnly, []);
    expect(a.modes.find((m) => m.id === "TURN")).toMatchObject({ reachable: false, answer: null });
    expect(a.state).toBe("clear");
  });
});
