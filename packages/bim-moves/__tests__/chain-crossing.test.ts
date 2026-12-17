/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove } from "../src";
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// A load on a track (synthetic) hangs from a rope that runs up to a head sheave S1 (radius 300 at (0, H),
// rope turning cw), down to a snatch block S2 (radius 400, ccw) and on to a counterweight on a vertical
// slide at x = 1500. Every straight run must keep out of every other sheave's disc: the run from the
// load to S1 passes S2 at a distance this test works out by hand.
const H = 8000;
type Node = { c: [number, number]; r: number; s: number };
/** Rope length by tangent points (a float oracle, independent of the solver's formulas). */
function ropeLength(nodes: Node[]): number {
  let len = 0;
  const pts: [number, number][][] = [];
  for (let k = 0; k + 1 < nodes.length; k++) {
    const p = nodes[k]!, q = nodes[k + 1]!, D = [q.c[0] - p.c[0], q.c[1] - p.c[1]] as const, d2 = D[0] ** 2 + D[1] ** 2;
    const e = p.s * p.r - q.s * q.r, T = Math.sqrt(d2 - e * e), u = [(T * D[0] - e * D[1]) / d2, (T * D[1] + e * D[0]) / d2] as const, n = [-u[1], u[0]] as const;
    pts.push([[p.c[0] - p.s * p.r * n[0], p.c[1] - p.s * p.r * n[1]], [q.c[0] - q.s * q.r * n[0], q.c[1] - q.s * q.r * n[1]]]);
    len += T;
  }
  for (let i = 1; i + 1 < nodes.length; i++) {
    const { c, r, s } = nodes[i]!, a = pts[i - 1]![1]!, b = pts[i]![0]!;
    const turn = s * (Math.atan2(b[1] - c[1], b[0] - c[0]) - Math.atan2(a[1] - c[1], a[0] - c[0]));
    len += r * (((turn % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
  }
  return len;
}
const sheaves = (x2: number): Node[] => [{ c: [0, H], r: 300, s: -1 }, { c: [x2, H - 2000], r: 400, s: 1 }];
function rig(x2: number, dir: [number, number] = [0, 1]): PlanarChain {
  const len = Math.hypot(...dir), A: [number, number] = [-300 + (1000 * dir[0]) / len, (1000 * dir[1]) / len];
  return {
    ground: "grid", driver: "lift",
    links: [{ id: "grid" }, { id: "load" }, { id: "weight" }],
    joints: [
      { id: "lift", kind: "P", a: "grid", b: "load", line: { at: [-300, 0], dir }, point: [0, 0], stops: { min: 0, max: 7000 } },
      { id: "cwt", kind: "P", a: "grid", b: "weight", line: { at: [1500, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0 } },
    ],
    legs: [{ id: "rope", a: "load", at: [0, 0], b: "weight", to: [0, 0],
      over: sheaves(x2).map((q) => ({ link: "grid", center: q.c, radius: q.r, turn: q.s > 0 ? "ccw" as const : "cw" as const })) }],
    couplings: [{ id: "line", terms: [{ joint: "rope", ratio: 1 }], offset: ropeLength([{ c: A, r: 0, s: 0 }, ...sheaves(x2), { c: [1500, 3000], r: 0, s: 0 }]), taut: { hangsOn: "cwt" } }],
  };
}
const startAt = (dir: [number, number] = [0, 1]) => {
  const len = Math.hypot(...dir);
  return { load: { x: -300 + (1000 * dir[0]) / len, y: (1000 * dir[1]) / len, deg: 0 }, weight: { x: 1500, y: 3000, deg: 0 } };
};
/** By hand: the gap between S2's disc and the straight run from the load (s along its track) to S1's left tangent. */
function gapAt(s: number, dir: [number, number], x2: number): number {
  const len = Math.hypot(...dir), ax = -300 + (s * dir[0]) / len, ay = (s * dir[1]) / len;
  const dx = -ax, dy = H - ay, d = Math.hypot(dx, dy), T = Math.sqrt(d * d - 300 ** 2);
  // Turning cw over S1, the rope keeps S1 on its right: AC turned left by asin(r/d).
  const a = Math.atan2(dy, dx) + Math.asin(300 / d), ux = Math.cos(a), uy = Math.sin(a);
  const wx = x2 - ax, wy = H - 2000 - ay, t = Math.max(0, Math.min(T, wx * ux + wy * uy));
  return Math.hypot(wx - t * ux, wy - t * uy) - 400;
}

describe("every rope run keeps out of every other sheave in its list", () => {
  it("snatch block 200 clear of the load's run (x = 300): certified; the rope length matches the tangent-point oracle at every end", () => {
    const ch = rig(300), p = certifyChain(ch, { from: 1000, to: 2500, start: startAt() });
    expect(p.state).toBe("certified");
    expect(gapAt(1000, [0, 1], 300)).toBeCloseTo(200, 6);
    const L = ropeLength([{ c: [-300, 1000], r: 0, s: 0 }, ...sheaves(300), { c: [1500, 3000], r: 0, s: 0 }]);
    for (const seg of p.segments) {
      const yA = seg.to, yB = (seg.end[4]![0] + seg.end[4]![1]) / 2;
      expect(Math.abs(ropeLength([{ c: [-300, yA], r: 0, s: 0 }, ...sheaves(300), { c: [1500, yB], r: 0, s: 0 }]) - L)).toBeLessThan(1e-6);
    }
    expect(checkChainWitness(ch, { from: 1000, to: 2500 }, p.segments)).toMatchObject({ ok: true, to: 2500 });
  });

  it("the block hung on the run's line (x = 0) cuts it 100 deep: Not proven wrap-run-crosses-sheave at the start; the checker refuses the clear proof there", () => {
    expect(gapAt(1000, [0, 1], 0)).toBeCloseTo(-100, 6);
    const p = certifyChain(rig(0), { from: 1000, to: 2500, start: startAt() });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-run-crosses-sheave", certifiedTo: 1000 });
    expect(p.state === "not-proven" && p.detail).toContain("sheave 1");
    const clear = certifyChain(rig(300), { from: 1000, to: 2500, start: startAt() });
    expect(checkChainWitness(rig(0), { from: 1000, to: 2500 }, clear.segments)).toMatchObject({ ok: false });
  });

  it("a load on a raked track (0.6 : 1) swings its rope into the block: halts just short of the hand-found contact", () => {
    const dir: [number, number] = [0.6, 1];
    // Bisect the by-hand gap: it closes between s = 1000 (55 mm) and 1500 (−31 mm).
    let lo = 1000, hi = 1500;
    for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (gapAt(m, dir, 300) > 0) lo = m; else hi = m; }
    const p = certifyChain(rig(300, dir), { from: 1000, to: 2000, start: startAt(dir) });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-run-crosses-sheave" });
    if (p.state !== "not-proven") return;
    expect(p.certifiedTo).toBeLessThan(lo);
    // Ran: halts at 1327.42 against 1327.47 by hand.
    expect(p.certifiedTo).toBeGreaterThan(lo - 1);
    expect(checkChainWitness(rig(300, dir), { from: 1000, to: p.certifiedTo }, p.segments)).toMatchObject({ ok: true });
  });

  it("as a move: a crossing run is the move's reason", () => {
    const model: ModelState = { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };
    const spec = (x2: number) => ({ kind: "chain" as const, chain: rig(x2), frame: { originMm: [0, 0, 0] as [number, number, number], plane: "xz" as const }, links: {}, from: 1000, to: 2500, start: startAt() });
    expect(checkChainMove(model, spec(300), []).state).toBe("clear");
    const cut = checkChainMove(model, spec(0), []);
    expect(cut.state).toBe("not-proven");
    expect(cut.proof.reasons.map((r) => r.reason)).toContain("wrap-run-crosses-sheave");
  });
});
