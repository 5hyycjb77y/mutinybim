/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkLatchMove, type LatchMove } from "../src/move-latch";
import type { PlanarChain } from "../src/geometry/chain";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";
import { chainRateOver, type CheckerChain } from "../src/geometry/chain-witness";

// The toggle clamp of move-latch.test.ts: crank r = 60 on the handle, link l = 150, plunger along x.
// x(θ) = r·cosθ + √(l² − r²·sin²θ) peaks at θ = 0, the dead centre. Synthetic.
const r = 60, l = 150;
const X = (deg: number) => { const t = (deg * Math.PI) / 180; return r * Math.cos(t) + Math.sqrt(l * l - r * r * Math.sin(t) ** 2); };
const dX = (deg: number) => { const t = (deg * Math.PI) / 180; return (-r * Math.sin(t) - (r * r * Math.sin(t) * Math.cos(t)) / Math.sqrt(l * l - r * r * Math.sin(t) ** 2)) * Math.PI / 180; };
function clamp(stop?: number): PlanarChain {
  return {
    ground: "body", driver: "handle",
    links: [{ id: "body" }, { id: "crank" }, { id: "link" }, { id: "plunger" }],
    joints: [
      { id: "handle", kind: "R", a: "body", b: "crank", at: { a: [0, 0], b: [0, 0] }, ...(stop !== undefined ? { stops: { min: stop } } : {}) },
      { id: "knee", kind: "R", a: "crank", b: "link", at: { a: [r, 0], b: [0, 0] } },
      { id: "wrist", kind: "R", a: "link", b: "plunger", at: { a: [l, 0], b: [0, 0] } },
      { id: "bar", kind: "P", a: "body", b: "plunger", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] },
    ],
  };
}
const start = (deg: number) => {
  const t = (deg * Math.PI) / 180, kx = r * Math.cos(t), ky = r * Math.sin(t), x = X(deg);
  return { crank: { x: 0, y: 0, deg }, link: { x: kx, y: ky, deg: (Math.atan2(-ky, x - kx) * 180) / Math.PI }, plunger: { x, y: 0, deg: 0 } };
};
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function bench(work?: number): ModelState {
  const elements: BimElement[] = [row("L", "level", { name: "Bench", elevationMm: 0 })];
  const part = (id: string, min: number[], max: number[]) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: min.map((v, i) => (v + max[i]!) / 2), size: min.map((v, i) => max[i]! - v) }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "L", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  part("head", [X(70) - 20, -10, 0], [X(70), 10, 20]);
  if (work !== undefined) part("work", [work, -40, 0], [work + 50, 40, 20]);
  return { modelId: "clamp", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const latch = (stop: number | undefined, to: number, extra: Partial<LatchMove> = {}, work?: number) => checkLatchMove(bench(work), {
  kind: "latch", chain: clamp(stop), frame: { originMm: [0, 0, 0], plane: "xy" }, links: { plunger: "head" }, from: 70, to, start: start(70), output: "bar", load: -1, ...extra,
}, []);

type Claims = { state: string; deadCentre: [number, number] | null; overCentre: [number | null, number | null]; snap: [number, number] | null; pieces: { from: number; to: number; sign: number }[] };
/** A forger re-digests after tampering, so the digest alone can't catch it: the checker must. */
function forge(w: MoveWitness, f: (w: { params: { chain: PlanarChain; output: string; load: number }; claims: Claims; segments: unknown[] }) => void): MoveWitness {
  const { digest: _d, ...body } = JSON.parse(JSON.stringify(w)) as MoveWitness;
  f(body as never);
  return { ...body, digest: witnessDigest(body) };
}
const reason = (w: MoveWitness) => { const c = checkWitness(w); return c.status === "rejected" ? c.reason : c.status; };

describe("latch witnesses: the honest ones check", () => {
  const cases = { over: latch(-8, -8), short: latch(5, 5), pull: latch(-8, -8, { load: 1 }), nostop: latch(undefined, -8), thick: latch(-8, -8, {}, X(0) - 0.4) };
  it("every latch answer's witness is kind latch and checks ok (no longer unchecked)", () => {
    for (const a of Object.values(cases)) {
      expect(a.proof.witness.kind).toBe("latch");
      expect(checkWitness(a.proof.witness)).toEqual({ status: "ok", certifiedTo: a.proof.witness.certifiedTo });
    }
  });
  it("over centre carries the bracket, the margins and the pieces from just before the bracket to the stop", () => {
    const c = cases.over.proof.witness.claims as Claims;
    expect(c.state).toBe("over-centre");
    expect(c.pieces.at(-1)!.to).toBe(-8);
    expect(c.pieces[0]!.to).toBe(c.deadCentre![0]);
    expect(c.pieces[0]!.sign).toBe(-1);
    expect(c.snap![0]).toBeLessThanOrEqual(X(0) - X(-8));
  });
  it("the checker's own rate holds the true rate at each piece's middle", () => {
    const w = cases.over.proof.witness, c = w.claims as Claims, segs = w.segments as { from: number; to: number; box: [number, number][] }[];
    const lifted: CheckerChain = { ...clamp(), joints: clamp().joints } as CheckerChain;
    for (const p of c.pieces) {
      const s = segs.find((g) => Math.min(p.from, p.to) >= Math.min(g.from, g.to) && Math.max(p.from, p.to) <= Math.max(g.from, g.to))!;
      const v = chainRateOver(lifted, s, p.from, p.to, "bar")!;
      const t = (p.from + p.to) / 2;
      expect(v.rate![0]).toBeLessThanOrEqual(dX(t) + 1e-12);
      expect(v.rate![1]).toBeGreaterThanOrEqual(dX(t) - 1e-12);
      expect(v.out[0]).toBeLessThanOrEqual(X(t) + 1e-9);
      expect(v.out[1]).toBeGreaterThanOrEqual(X(t) - 1e-9);
    }
  });
});

describe("latch witnesses: tampered ones are refused (mutants, re-digested)", () => {
  const over = latch(-8, -8).proof.witness, short = latch(5, 5).proof.witness;
  it("a flipped piece sign", () => {
    expect(reason(forge(over, (w) => { w.claims.pieces[2]!.sign = -1; }))).toBe("latch-sign");
    expect(reason(forge(over, (w) => { w.claims.pieces[0]!.sign = 1; }))).toBe("latch-sign");
  });
  it("a bracket shifted to 0.5°, with pieces made up to match", () => {
    expect(reason(forge(over, (w) => {
      const c = w.claims;
      c.deadCentre = [0.5, 0.4];
      c.pieces = [{ from: 0.6, to: 0.5, sign: -1 }, { from: 0.5, to: 0.4, sign: 0 }, { from: 0.4, to: c.pieces[2]!.from, sign: 1 }, ...c.pieces.slice(2)];
    }))).toBe("latch-sign");
  });
  it("a bracket that names no piece", () => {
    expect(reason(forge(over, (w) => { w.claims.deadCentre = [1, 0.9]; }))).toBe("latch-bracket");
  });
  it("an over-centre margin or a snap stretched", () => {
    expect(reason(forge(over, (w) => { w.claims.overCentre = [9, 9.1]; }))).toBe("latch-over-centre");
    expect(reason(forge(over, (w) => { w.claims.snap = [1, 1.1]; }))).toBe("latch-snap");
    expect(reason(forge(over, (w) => { w.claims.snap = [0.8, 0.81]; }))).toBe("latch-snap");
  });
  it("the load turned round, or the stop taken off the declared chain", () => {
    expect(reason(forge(over, (w) => { w.params.load = 1; }))).toBe("latch-into-stop");
    // With no stop at −8 the lifted chain is the declared one: the claims stand on nothing.
    expect(reason(forge(over, (w) => { w.params.chain = clamp(); }))).toBe("latch-stop");
  });
  it("short of centre dressed up as over centre", () => {
    expect(["latch-bracket", "latch-into-stop", "latch-sign"]).toContain(reason(forge(short, (w) => {
      w.claims.state = "over-centre"; w.claims.deadCentre = [5.5, 5]; w.claims.overCentre = [0, 0.5]; w.claims.snap = [0, 0];
      w.claims.pieces = [{ from: 6, to: 5.5, sign: -1 }, { from: 5.5, to: 5, sign: 1 }];
    })));
  });
  it("a short latch with its last sign flipped, or a positive margin", () => {
    expect(reason(forge(short, (w) => { w.claims.pieces[0]!.sign = -w.claims.pieces[0]!.sign; }))).not.toBe("ok");
    expect(reason(forge(short, (w) => { w.claims.overCentre = [1, 2]; }))).toBe("latch-over-centre");
  });
  it("a motion segment nudged is caught by the chain checker underneath", () => {
    expect(reason(forge(over, (w) => { const s = w.segments[0] as { u: [number, number][] }; s.u[0] = [s.u[0]![0] + 1, s.u[0]![1] + 1]; }))).toBe("enclosure");
  });
  it("untouched but re-labelled with a stale digest is a digest fault", () => {
    expect(reason({ ...over, certifiedTo: -7 })).toBe("digest");
  });
});
