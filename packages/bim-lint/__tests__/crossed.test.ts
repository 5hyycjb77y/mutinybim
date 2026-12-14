/** @jest-environment node */
// 3D tier "M" (crossed.ts): fixed crossed axes coupled by ratio and Hooke rows, requirement rows, contact against a
// bored wall, and the zero-import checker (crossed-witness.ts). Synthetic. The gate of PLAN-3D-JOINTS-2026-12-14.md:
// closed forms accepted, ≥ 12 tampers rejected, verdict parity on fixed seeds, no Blocked or Not proven turned
// Clear, all in under 5 s in plain node.
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { checkCrossedMove, recheckCrossed, sealCrossed, spatialDigest, type CrossedSpec, type CrossedWitness, type V3 } from "../src/geometry/crossed";
import { CROSSED_TRAVEL_STORED, declaredView } from "../src/geometry/crossed-witness";
import { cardanDrive, CARDAN_DEFAULTS, closedDouble, earReach, hookeOut, hookeRatio, type CardanDrive } from "../src/geometry/crossed-templates";

const drive = (over: Partial<CardanDrive>) => cardanDrive({ ...CARDAN_DEFAULTS, ...over });
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
/** Re-seal every digest after a tamper, as a forger would: the checker must catch the forgery on the maths. */
const reseal = (w: CrossedWitness): CrossedWitness => sealCrossed(w);
/** The same witness as round 14 wrote it (`mutiny.spatial/1`): every digest over every number as written. */
function round14(w: CrossedWitness): CrossedWitness {
  const { digest: _d, storedDigest: _s, ...x } = clone(w) as any;
  x.schema = "mutiny.spatial/1"; x.travelDigest = spatialDigest(x.travel); x.obstacles.travelDigest = x.travelDigest; x.obstacleDigest = spatialDigest(x.obstacles);
  return { ...x, digest: spatialDigest(x) };
}
const inside = (x: number, v: readonly [number, number]) => v[0] <= x && x <= v[1];

/** The test's own float oracle: the deepest any ear vertex reaches into the wall over the run, sampled every 0.01°. */
function oracle(d: CardanDrive): { depth: number; at: number } {
  const s = cardanDrive(d), b = s.bodies[1]!, dir = b.axis.dir, e1 = b.ref;
  const e2: V3 = [dir[1] * e1[2] - dir[2] * e1[1], dir[2] * e1[0] - dir[0] * e1[2], dir[0] * e1[1] - dir[1] * e1[0]];
  let depth = -Infinity, at = d.from;
  for (let t = d.from; t <= d.to; t += 0.01) {
    const th = (hookeOut(d.beta, t) * Math.PI) / 180, c = Math.cos(th), sn = Math.sin(th);
    for (const p of s.pieces!) for (const v of p.vertices) {
      const q = [0, 1, 2].map((k) => b.axis.at[k]! + v[0] * dir[k]! + c * (v[1] * e1[k]! + v[2] * e2[k]!) + sn * (v[1] * e2[k]! - v[2] * e1[k]!));
      if (q[0]! < 0 && q[0]! > -d.thickness) { const r = Math.hypot(q[1]!, q[2]!) - d.bore; if (r > depth) { depth = r; at = t; } }
    }
  }
  return { depth, at };
}

describe("closed forms", () => {
  it("Hooke at β = 30°: every box holds tan θ₂ = cos β·tan θ₁, through 90° and 270° on one continuous branch", () => {
    const a = checkCrossedMove(drive({ beta: 30, bore: 70 }));
    expect(a.verdict).toBe("clear");
    expect(recheckCrossed(a.witness).ok).toBe(true);
    let worst = 0;
    for (const s of a.witness.travel.segments) {
      const [b] = s.bodies, tm = s.from / 2 + s.to / 2;
      for (const t of [s.from, tm, s.to]) expect(inside(hookeOut(30, t), b!.box)).toBe(true);
      expect(inside(hookeOut(30, tm), b!.mid)).toBe(true);
      worst = Math.max(worst, b!.box[1] - b!.box[0]);
    }
    expect(inside(360, a.witness.travel.segments.at(-1)!.bodies[0]!.box)).toBe(true);   // 360° out for 360° in: no atan jump
    expect(worst).toBeLessThan(3);
    // The speed row: each piece holds the closed-form ω₂/ω₁, and the band [cos β, 1/cos β] is reached.
    const sp = a.rows.find((r) => r.id === "speed")!;
    for (const p of sp.pieces) for (const t of [p.from, (p.from + p.to) / 2, p.to]) expect(inside(hookeRatio(30, t), p.value)).toBe(true);
    expect(sp.enclosure![0]).toBeLessThanOrEqual(Math.cos(Math.PI / 6));
    expect(sp.enclosure![1]).toBeGreaterThanOrEqual(1 / Math.cos(Math.PI / 6));
    expect(sp.enclosure![1] - 1 / Math.cos(Math.PI / 6)).toBeLessThan(1e-6);
  });
  it("a double Cardan in phase gives the identity; out of phase by 90° gives tan θ₃ = cos²β·tan θ₁", () => {
    const a = checkCrossedMove(drive({ beta: 30, layout: "double" }));
    expect(a.verdict).toBe("clear");
    for (const s of a.witness.travel.segments) { expect(inside(s.from, s.bodies[1]!.box)).toBe(true); expect(inside(s.to, s.bodies[1]!.box)).toBe(true); expect(inside(s.from / 2 + s.to / 2, s.bodies[1]!.mid)).toBe(true); }
    const ph = a.rows.find((r) => r.id === "phase")!, sp = a.rows.find((r) => r.id === "speed")!;
    expect(ph.status).toBe("met"); expect(ph.enclosure![1]).toBeLessThan(0.02);
    expect(sp.status).toBe("met"); expect(sp.enclosure![0]).toBeGreaterThan(0.98); expect(sp.enclosure![1]).toBeLessThan(1.02);
    const b = checkCrossedMove(drive({ beta: 30, layout: "double", phase: 90 }));
    for (const s of b.witness.travel.segments) for (const t of [s.from, s.to]) expect(inside(closedDouble(30, 90, t), s.bodies[1]!.box)).toBe(true);
    expect(b.rows.find((r) => r.id === "phase")!.status).toBe("short");
    expect(b.rows.find((r) => r.id === "speed")!.status).toBe("short");
    expect(recheckCrossed(b.witness).ok).toBe(true);
  });
  it("ratio rows: a bevel pair (−1) on crossed axes and a worm (1/40) on skew axes hold θ = ratio·θ + offset", () => {
    const spec: CrossedSpec = {
      bodies: [
        { id: "in", axis: { at: [0, 0, 0], dir: [1, 0, 0] }, ref: [0, 1, 0] },
        { id: "bevel", axis: { at: [50, 0, 0], dir: [0, 1, 0] }, ref: [0, 0, 1] },
        { id: "wheel", axis: { at: [50, 80, 30], dir: [0, 0, 1] }, ref: [1, 0, 0] },
      ],
      driver: "in", from: -30, to: 400, reference: { bevel: 12, wheel: 0.3 },
      rows: [{ kind: "ratio", from: "in", to: "bevel", ratio: -1, offset: -18 }, { kind: "ratio", from: "bevel", to: "wheel", ratio: 1 / 40, offset: 0.3 - 12 / 40 }],
      requirements: [{ id: "wheel-speed", kind: "speed", body: "wheel", band: [-0.026, -0.024], stroke: { from: -30, to: 400 } }],
    };
    const a = checkCrossedMove(spec);
    expect(a.verdict).toBe("clear");
    for (const s of a.witness.travel.segments) for (const t of [s.from, s.to]) {
      expect(inside(-t - 18, s.bodies[0]!.box)).toBe(true);
      expect(inside((-t - 18) / 40 + 0.3 - 12 / 40, s.bodies[1]!.box)).toBe(true);
    }
    expect(a.rows[0]!.status).toBe("met");
    expect(recheckCrossed(a.witness).ok).toBe(true);
  });
  it("β at or near 90° refuses, never Clear; a witness that certifies travel there is rejected", () => {
    for (const beta of [75, 80, 89.9, 90]) {
      const a = checkCrossedMove(drive({ beta }));
      expect(a.verdict).toBe("not_proven"); expect(a.stop).toBe("beta-near-90"); expect(a.witness.travel.segments.length).toBe(0);
      const v = recheckCrossed(a.witness); expect(v.ok && v.verdict).toBe("not_proven");
    }
    const ok = checkCrossedMove(drive({ beta: 74, bore: 200 })), w = clone(ok.witness);
    expect(ok.verdict).toBe("clear");
    const lean = (80 * Math.PI) / 180;
    (w.travel.spec.bodies[1] as { axis: { dir: V3 } }).axis.dir = [Math.cos(lean), Math.sin(lean), 0];
    const v = recheckCrossed(reseal(w)); expect(v.ok).toBe(false); expect(!v.ok && v.reason).toBe("beta");
  });
});

describe("contact with the sleeve", () => {
  it("the yoke clears at a small β, is Blocked at β = 40° with a witnessed vertex, and the closed form agrees", () => {
    expect(earReach({ ...CARDAN_DEFAULTS, beta: 40 }).r).toBeGreaterThan(CARDAN_DEFAULTS.bore - 3);
    const clear = checkCrossedMove(drive({ beta: 20 })), hit = checkCrossedMove(drive({ beta: 40 }));
    expect(clear.verdict).toBe("clear"); expect(clear.verified).toEqual([0, 360]);
    expect(hit.verdict).toBe("blocked"); expect(hit.contact!.piece).toMatch(/^ear/);
    const o = oracle({ ...CARDAN_DEFAULTS, beta: 40 });
    expect(o.depth).toBeGreaterThan(0);
    // The float oracle's first entry is just before the witnessed segment, and the verified range ends before it.
    const first = (() => { for (let t = 0; t <= 360; t += 0.01) if (oracle({ ...CARDAN_DEFAULTS, beta: 40, from: t, to: t + 0.001 }).depth > 0) return t; return NaN; })();
    expect(first).toBeLessThanOrEqual(hit.contact!.at[1]);
    expect(hit.verified[1]).toBeLessThanOrEqual(first);
    const v = recheckCrossed(hit.witness);
    expect(v.ok && v.verdict).toBe("blocked");
  });
  it("at the grazing β the answer is Not proven, and on either side it is decided", () => {
    const graze = 34.239026905503124;   // the float oracle's bisection: deepest reach = bore
    expect(Math.abs(oracle({ ...CARDAN_DEFAULTS, beta: graze }).depth)).toBeLessThan(1e-4);
    expect(checkCrossedMove(drive({ beta: graze })).verdict).toBe("not_proven");
    expect(checkCrossedMove(drive({ beta: graze - 0.05 })).verdict).toBe("clear");
    expect(checkCrossedMove(drive({ beta: graze + 0.05 })).verdict).toBe("blocked");
  });
});

describe("tampers, each re-sealed so only the maths can catch it", () => {
  const hit = checkCrossedMove(drive({ beta: 40 })).witness;
  const single30 = checkCrossedMove(drive({ beta: 30 })).witness;
  const dbl = checkCrossedMove(drive({ beta: 30, layout: "double" })).witness;
  const ratio = checkCrossedMove({
    bodies: [{ id: "in", axis: { at: [0, 0, 0], dir: [1, 0, 0] }, ref: [0, 1, 0] }, { id: "w", axis: { at: [0, 40, 20], dir: [0, 0, 1] }, ref: [1, 0, 0] }],
    driver: "in", from: 0, to: 90, reference: { w: 0 }, rows: [{ kind: "ratio", from: "in", to: "w", ratio: 0.5, offset: 0 }],
  }).witness;
  type T = [string, CrossedWitness, (w: any) => void, string?];
  const cases: T[] = [
    ["a forged ratio", ratio, (w) => { w.travel.spec.rows[0].ratio = 0.52; }, "krawczyk"],
    ["a forged β (claimed 25°)", single30, (w) => { w.travel.betas[0].deg = 25; w.travel.betas[0].cos = [Math.cos(25 * Math.PI / 180) - 1e-12, Math.cos(25 * Math.PI / 180) + 1e-12]; }, "beta"],
    ["a forged phase (the double Cardan's second yoke 5° off)", dbl, (w) => { w.travel.spec.rows[1].phase = 5; }, "krawczyk"],
    ["a false Clear over a contact", hit, (w) => { w.obstacles.verdict = "clear"; }, "verdict"],
    ["a false met on a short speed row", single30, (w) => { w.travel.rows[0].status = "met"; }, "row-status"],
    ["a contact hidden as clear", hit, (w) => { w.obstacles.claims[w.obstacles.claims.length - 1] = { status: "clear", forms: ["bore", "bore"] }; w.obstacles.verdict = "clear"; }, "obstacle-clear"],
    ["a shrunk box off the root", single30, (w) => { const b = w.travel.segments[45].bodies[0]; b.box = [b.box[0] + 0.5, b.box[1]]; }, "krawczyk"],
    ["the far branch swapped in (+180°)", single30, (w) => { const b = w.travel.segments[45].bodies[0]; b.box = [b.box[0] + 180, b.box[1] + 180]; b.mid = [b.mid[0] + 180, b.mid[1] + 180]; b.y = -b.y; }, "join"],
    ["a gap between segments", single30, (w) => { w.travel.segments.splice(20, 1); }, "segment-range"],
    ["a NaN preconditioner", single30, (w) => { w.travel.segments[3].bodies[0].y = "NaN"; }],
    ["a widened verified range on a Blocked run", hit, (w) => { w.obstacles.verified = [0, 60]; }, "verified"],
    ["a narrowed speed piece", dbl, (w) => { const p = w.travel.rows[0].pieces[10]; p.value = [1, 1]; }, "row-enclosure"],
    ["a forged contact vertex", hit, (w) => { w.obstacles.claims[w.obstacles.claims.length - 1].vertex = 7; }, "obstacle-contact"],
    ["a wider bore under the same claims", hit, (w) => { w.obstacles.walls[0].bore = 75; }, "obstacle-contact"],
    ["a reference pose off the branch", single30, (w) => { w.travel.spec.reference.out = 180; }, "reference"],
    ["a short pointing at an in-band segment", single30, (w) => { w.travel.rows[0].at = [44, 46]; }, "row-status"],
    ["a certified travel cut short", single30, (w) => { w.travel.segments.pop(); }, "travel-state"],
    ["a narrowed phase enclosure", dbl, (w) => { w.travel.rows[1].enclosure = [0, 0.001]; }, "row-enclosure"],
  ];
  for (const [name, base, mutate, reason] of cases) it(`rejects ${name}`, () => {
    const w = clone(base);
    expect(recheckCrossed(w).ok).toBe(true);
    mutate(w);
    // The raw tamper fails on its digest.
    expect(recheckCrossed(w).ok).toBe(false);
    const v = recheckCrossed(reseal(w));
    expect(v.ok).toBe(false);
    if (reason && !v.ok) expect(v.reason).toBe(reason);
  });
  it("counts at least 12 tampers", () => { expect(cases.length).toBeGreaterThanOrEqual(12); });
});

describe("the spatial envelope (spatial-schema.ts)", () => {
  const w = checkCrossedMove(drive({ beta: 30, bore: 70 })).witness;
  /** A witness as written before round 14: the old string and no envelope digest. */
  const legacy = (x: CrossedWitness) => { const { digest: _d, ...rest } = round14(x); return { ...rest, schema: "mutiny.witness.spatial/1" } as unknown as CrossedWitness; };
  it("writes mutiny.spatial/2: digest over the head, storedDigest over every number as written", () => {
    expect(w.schema).toBe("mutiny.spatial/2");
    const { digest, storedDigest, travel: _t, obstacles: _o, ...head } = w;
    expect(digest).toBe(`sha256:${sha256HexOf(canonicalJson(head))}`);
    const { digest: _d, storedDigest: _s, ...body } = w;
    expect(storedDigest).toBe(`sha256:${sha256HexOf(canonicalJson(body))}`);
  });
  it("reads a round-14 witness (mutiny.spatial/1) and says so; a stale one is refused", () => {
    const v = recheckCrossed(round14(w));
    expect(v.ok && v.verdict).toBe("clear");
    expect(v.ok && v.legacy).toMatch("round 14");
    const t = round14(w) as any; t.travel.segments[3].bodies[0].box[0] -= 1e-9;
    expect(recheckCrossed(t).ok).toBe(false);
  });
  it("reads a legacy witness and says so; the same tampers still fail under the old string", () => {
    const v = recheckCrossed(legacy(w));
    expect(v.ok && v.verdict).toBe("clear");
    expect(v.ok && v.legacy).toMatch("legacy schema");
    const now = recheckCrossed(w);
    expect(now.ok && now.legacy).toBeUndefined();
    const t = legacy(w) as any;
    t.obstacles.verdict = "blocked";
    const travelDigest = spatialDigest(t.travel);
    t.obstacles.travelDigest = travelDigest; t.obstacleDigest = spatialDigest(t.obstacles);
    expect(recheckCrossed(t).ok).toBe(false);
  });
  it("refuses a current witness with its envelope digest stripped or stale", () => {
    const { digest: _d, ...bare } = clone(w);
    const a = recheckCrossed(bare as CrossedWitness);
    expect(!a.ok && a.reason).toBe("digest");
    const c = clone(w) as any; c.travel.spec.to = 359;
    expect(recheckCrossed(c).ok).toBe(false);
    const d = clone(w) as any; d.travel.segments[2].bodies[0].box[1] += 1e-9;
    const r = recheckCrossed(d);
    expect(!r.ok && r.reason).toBe("stored-digest");
    const e = clone(w) as any; e.travel.spec.from = 1e-9;
    const q = recheckCrossed(e);
    expect(!q.ok && q.reason).toBe("travel-digest");
  });
  it("refuses another kind, re-sealed or not", () => {
    for (const kind of ["lift", "carried"]) {
      const v = recheckCrossed(sealCrossed({ ...clone(w), kind } as any));
      expect(!v.ok && v.reason).toBe("kind");
    }
    expect(recheckCrossed({ ...clone(w), schema: "mutiny.spatial/3" } as any).ok).toBe(false);
  });
});

describe("parity, honesty, digests, speed", () => {
  it("fixed seeds: the reader re-derives the solver's verdict, and no contact the float oracle sees is ever Clear", () => {
    let seed = 1202;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let i = 0; i < 16; i++) {
      const d: CardanDrive = { ...CARDAN_DEFAULTS, beta: 5 + 55 * rnd(), bore: 50 + 20 * rnd(), reach: 45 + 25 * rnd(), radius: 15 + 15 * rnd(), from: 0, to: 120 + 240 * rnd() };
      const a = checkCrossedMove(cardanDrive(d)), v = recheckCrossed(a.witness), o = oracle(d);
      expect(v.ok).toBe(true);
      if (!v.ok) continue;
      expect(v.verdict).toBe(a.verdict);
      expect(v.verified).toEqual(a.verified);
      if (o.depth > 1e-6) expect(a.verdict).not.toBe("clear");
      if (a.verdict === "blocked") expect(o.depth).toBeGreaterThan(0);
      if (a.verdict === "clear") expect(o.depth).toBeLessThan(0);
    }
  });
  it("the digest is bim-kernel's sha256 of canonical JSON, part by part, over each part's declared view", () => {
    const w = checkCrossedMove(drive({ beta: 40 })).witness;
    expect(w.travelDigest).toBe(`sha256:${sha256HexOf(canonicalJson(declaredView(w.travel, CROSSED_TRAVEL_STORED)))}`);
    const { claims: _c, ...declared } = w.obstacles;
    expect(w.obstacleDigest).toBe(`sha256:${sha256HexOf(canonicalJson(declared))}`);
    expect(JSON.stringify(declaredView(w.travel, CROSSED_TRAVEL_STORED))).not.toMatch(/"segments"|"box"|"mid"|"enclosure"/);
  });
  it("an obstacle edit leaves the travel digest alone; the stored preconditioner is optional", () => {
    const a = checkCrossedMove(drive({ beta: 20 })), b = checkCrossedMove(drive({ beta: 20, bore: 61 })), c = checkCrossedMove(drive({ beta: 20 }), { storeY: false });
    expect(b.witness.travelDigest).toBe(a.witness.travelDigest);
    expect(b.witness.obstacleDigest).not.toBe(a.witness.obstacleDigest);
    expect(c.witness.travel.segments[0]!.bodies[0]!.y).toBeUndefined();
    expect(recheckCrossed(c.witness).ok).toBe(true);
  });
  it("a Set stays under 250 ms", () => {
    for (const over of [{ beta: 20 }, { beta: 40 }, { beta: 30, layout: "double" as const }, { beta: 34.239026905503124 }]) {
      checkCrossedMove(drive(over));
      const t = performance.now(), a = checkCrossedMove(drive(over)), ms = performance.now() - t;
      expect(ms).toBeLessThan(250);
      expect(a.ms).toBeLessThan(250);
    }
  });
});
