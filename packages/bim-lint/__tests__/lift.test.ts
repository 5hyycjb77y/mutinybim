/** @jest-environment node */
/**
 * Moves 3D tier W, lift along the plane's normal (geometry/lift.ts) and its independent checker
 * (geometry/lift-witness.ts). The standing 3D gate (PLAN-3D-JOINTS-2026-12-14.md):
 *  - closed forms accepted: the rising butt (lift = h·φ/90°) and the swing clamp M269 (90° over a 20 mm
 *    stroke, then a 15 mm clamp) against the exact height;
 *  - at least 12 tamper mutations, every one re-digested so the content check is what refuses it;
 *  - verdict parity on fixed seeds against the closed-form margin;
 *  - no Blocked or Not proven ever restated as Clear;
 *  - the planar travel inside is certifyChain's own, byte for byte;
 *  - all of it in plain node in well under 5 s, and a Set under 250 ms.
 */
import { certifyChain } from "../src/geometry/chain";
import { checkLiftMove, liftDigestOf, obstacleDigestOf, risingButt, risingButtMargin, sealLift, swingClamp, swingClampHeight, type LiftWitness } from "../src/geometry/lift";
import { checkLiftWitness, type LiftWitnessIn } from "../src/geometry/lift-witness";
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { checkCrossedMove } from "../src/geometry/crossed";
import { checkCrossedWitness } from "../src/geometry/crossed-witness";
import { cardanDrive, CARDAN_DEFAULTS } from "../src/geometry/crossed-templates";

type Iv = readonly [number, number];
const has = (x: Iv, v: number, slop = 1e-9) => x[0] - slop <= v && v <= x[1] + slop;
const DOOR = { carpet: 11, gap: 10 };
const check = (w: LiftWitness) => checkLiftWitness(w as unknown as LiftWitnessIn);
/** A deep copy, changed by `f`, with all four digests recomputed: only the content check can refuse it. */
function forge(w: LiftWitness, f: (x: any) => void): LiftWitness {
  const x = structuredClone(w) as any;
  f(x);
  return sealLift(x) as LiftWitness;
}
/** The same witness as round 14 wrote it (`mutiny.spatial/1`): every digest over every number as written. */
function round14(w: LiftWitness): LiftWitness {
  const { digest: _d, storedDigest: _s, ...x } = structuredClone(w) as any;
  x.schema = "mutiny.spatial/1"; x.travelDigest = sha(x.travel); x.obstacleDigest = sha(x.obstacles);
  return { ...x, digest: sha(x) };
}
const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
const reason = (w: LiftWitness) => { const c = check(w); return c.status === "rejected" ? c.reason : `accepted:${c.verdict}`; };

describe("closed forms", () => {
  it("the rising butt: every segment's lift holds h·φ/90° at its ends and middle, no wider than h·Δφ/90°", () => {
    for (const rise of [12, 6, 3.5]) {
      const a = checkLiftMove(risingButt({ rise, ...DOOR }));
      const t = a.witness.travel;
      expect(t.segments.length).toBeGreaterThan(0);
      t.segments.forEach((s, k) => {
        const w = t.lift[k]!.leaf!;
        for (const phi of [s.from, (s.from + s.to) / 2, s.to]) expect(has(w, (rise * phi) / 90, 0)).toBe(true);
        expect(w[1] - w[0]).toBeLessThan((rise * Math.abs(s.to - s.from)) / 90 + 1e-12);
      });
      expect(check(a.witness).status).toBe("ok");
    }
  });

  it("the rising butt: Clear at h = 12 mm, Blocked at 6 mm with the contact where the closed form puts it", () => {
    const m12 = risingButtMargin({ rise: 12, ...DOOR }), m6 = risingButtMargin({ rise: 6, ...DOOR });
    expect(m12.margin).toBeGreaterThan(0.25);
    expect(m6.margin).toBeLessThan(-0.3);
    const clear = checkLiftMove(risingButt({ rise: 12, ...DOOR }));
    expect(clear.verdict).toBe("clear");
    expect(clear.verified.clear).toEqual([0, 90]);
    const blocked = checkLiftMove(risingButt({ rise: 6, ...DOOR }));
    expect(blocked.verdict).toBe("blocked");
    const c = blocked.contact!;
    // The free edge is over the carpet past enterDeg, and the door's bottom is under the carpet's top until 90·(t − g)/h.
    expect(Math.min(c.from, c.to)).toBeGreaterThan(m6.enterDeg);
    expect(Math.max(c.from, c.to)).toBeLessThan((90 * (DOOR.carpet - DOOR.gap)) / 6);
    expect(c.height.body[0]).toBeLessThan(DOOR.carpet);
    const r = check(blocked.witness);
    expect(r.status === "ok" && r.verdict).toBe("blocked");
    expect(r.status === "ok" && r.contact?.obstacle).toBe("carpet");
    expect(blocked.verified.clear[1]).toBeLessThanOrEqual(Math.min(c.from, c.to));
  });

  it("the rising butt: Not proven when the margin is tighter than the proof resolution, with the clear prefix up to it", () => {
    const d = { rise: 9.381, ...DOOR };
    const m = risingButtMargin(d);
    expect(Math.abs(m.margin)).toBeLessThan(1e-4);
    const a = checkLiftMove(risingButt(d));
    expect(a.verdict).toBe("not_proven");
    expect(a.stop?.reason).toBe("contact-possible");
    expect(a.verified.clear[1]).toBeLessThan(m.enterDeg);
    expect(a.verified.clear[1]).toBeGreaterThan(m.enterDeg - 0.01);
    const r = check(a.witness);
    expect(r.status === "ok" && r.verdict).toBe("not_proven");
    expect(r.status === "ok" && r.verified.clear).toEqual(a.verified.clear);
  });

  it("the swing clamp M269: 90° over a 20 mm stroke, then a 15 mm clamp, against the exact height", () => {
    const dims = {};
    const a = checkLiftMove(swingClamp(dims));
    expect(a.verdict).toBe("clear");
    expect(a.verified.hold).toEqual([0, 1]);
    const t = a.witness.travel;
    t.segments.forEach((s, k) => {
      for (const phi of [s.from, (s.from + s.to) / 2, s.to]) expect(has(t.lift[k]!.arm!, swingClampHeight(dims, "swing", phi), 0)).toBe(true);
    });
    // The hold: re-derived by the checker per hold cell; the end of the clamp is exactly −35 mm.
    const r = check(a.witness);
    expect(r.status === "ok" && r.verdict).toBe("clear");
    expect(swingClampHeight(dims, "clamp", 1)).toBe(-35);
    const holdCells = a.witness.obstacles.cells.filter((c) => c.phase === "hold");
    expect(holdCells.at(-1)!.to).toBe(1);
    // A part 0.5 mm higher than the clamped arm's bottom: the clamp's last stroke meets it.
    const hit = checkLiftMove(swingClamp({ part: 5.5 }));
    expect(hit.verdict).toBe("blocked");
    expect(hit.contact?.phase).toBe("hold");
    expect(hit.contact?.obstacle).toBe("part");
    const rh = check(hit.witness);
    expect(rh.status === "ok" && rh.verdict).toBe("blocked");
  });
});

describe("tamper mutations (each re-digested)", () => {
  const clear = checkLiftMove(risingButt({ rise: 12, ...DOOR })).witness;
  const blocked = checkLiftMove(risingButt({ rise: 6, ...DOOR })).witness;
  const np = checkLiftMove(risingButt({ rise: 9.381, ...DOOR })).witness;
  const clamp = checkLiftMove(swingClamp()).witness;
  const cases: [string, LiftWitness, (x: any) => void][] = [
    ["a forged lead", clear, (x) => { x.travel.lifts[0].lead.rate = 6 / 90; }],
    ["a forged lift (raised)", blocked, (x) => { x.travel.lift = x.travel.lift.map((r: any) => ({ leaf: [r.leaf[0] + 1, r.leaf[1] + 1] })); }],
    ["a forged lift (narrowed)", clear, (x) => { const r = x.travel.lift[0].leaf; x.travel.lift[0].leaf = [r[0], r[0]]; }],
    ["a forged cell lift", clear, (x) => { const c = x.obstacles.cells[2]; c.w.leaf = [c.w.leaf[0] + 0.5, c.w.leaf[1] + 0.5]; }],
    ["a false Clear from Blocked", blocked, (x) => { x.obstacles.verdict = "clear"; x.obstacles.contact = null; x.obstacles.stop = null; }],
    ["a false Clear from Not proven", np, (x) => { x.obstacles.verdict = "clear"; x.obstacles.stop = null; }],
    ["a false Clear: cells stretched to the end", np, (x) => {
      // Cover the rest of the travel, segment by segment, with the last cell's separator.
      const c = x.obstacles.cells, sep = c.at(-1).sep;
      let at = c.at(-1).to;
      x.travel.segments.forEach((s: any, k: number) => { if (s.to > at) { c.push({ phase: "travel", from: at, to: s.to, seg: k, sep, w: { leaf: [9.381 * at / 90, 9.381 * s.to / 90] } }); at = s.to; } });
      x.obstacles.clearTo = 90; x.obstacles.verdict = "clear"; x.obstacles.stop = null; }],
    ["a false Blocked on a Clear run", clear, (x) => {
      // Cut the clear prefix at a cell end, then claim the door meets the carpet in the next cell.
      const c = x.obstacles.cells, i = c.findIndex((y: any) => y.to > 30), cell = c[i];
      x.obstacles.cells = c.slice(0, i); x.obstacles.clearTo = cell.from;
      x.obstacles.contact = { phase: "travel", from: cell.from, to: cell.to, seg: cell.seg, link: "leaf", piece: 0, obstacle: "carpet", opiece: 0, plan: { kind: "body-vertex", i: 1 }, height: { body: [0, 1], obstacle: [0, 11] } };
      x.obstacles.verdict = "blocked"; }],
    ["a forged contact certificate", blocked, (x) => { x.obstacles.contact.plan = { kind: "body-vertex", i: 0 }; }],
    ["a contact moved before the clear prefix", blocked, (x) => { const c = x.obstacles.contact; x.obstacles.contact = { ...c, from: 1, to: 2, seg: 0 }; }],
    ["a flipped plan axis", clear, (x) => { const s = x.obstacles.cells[0].sep[0]; x.obstacles.cells[0].sep[0] = s.by === "plan" ? { by: "plan", axis: [-s.axis[0], -s.axis[1]] } : { by: "below" }; }],
    ["a height separator swapped in", clear, (x) => { x.obstacles.cells[0].sep[0] = { by: "above" }; }],
    ["a cell dropped (a gap)", clear, (x) => { x.obstacles.cells.splice(1, 1); }],
    ["a cell outside its segment", clear, (x) => { x.obstacles.cells[0].seg = x.travel.segments.length - 1; }],
    ["the carpet raised under the claims", clear, (x) => { x.obstacles.obstacles[0].pieces[0].band = [0, 30]; }],
    ["a planar segment moved", clear, (x) => { x.travel.segments[0].u[2] = [x.travel.segments[0].u[2][0] + 0.01, x.travel.segments[0].u[2][1] + 0.01]; }],
    ["the travel cut short but still 'certified'", clear, (x) => { x.travel.segments.pop(); x.travel.lift.pop(); }],
    ["a reference pose moved", clear, (x) => { x.travel.reference.poses.leaf.w = 3; }],
    ["a malformed stored Y", clear, (x) => { x.travel.precond = x.travel.segments.map(() => [[1]]); }],
    ["a forged hold stroke under the claims", clamp, (x) => { x.travel.hold.lifts[0].to = -45; }],
    ["a hold cell past τ = 1", clamp, (x) => { const h = x.obstacles.cells.filter((c: any) => c.phase === "hold").at(-1); h.to = 1.5; x.obstacles.holdClearTo = 1.5; }],
  ];
  for (const [name, base, f] of cases) {
    it(`refuses ${name}`, () => {
      expect(check(base).status).toBe("ok");
      expect(reason(forge(base, f))).not.toContain("accepted");
    });
  }
  it("refuses an edit without re-digesting, and a stale travel digest", () => {
    const x = structuredClone(clear) as any;
    x.obstacles.clearTo = 45;
    expect(reason(x)).toBe("obstacle-digest");
    const y = structuredClone(clear) as any;
    y.travel.lifts[0].lead.rate = 1;
    const { digest: _d, ...body } = y;
    y.digest = liftDigestOf(body);
    expect(reason(y)).toBe("travel-digest");
    // A stored number edited without re-sealing: its declared digests stand, the seal does not.
    const z = structuredClone(clear) as any;
    z.travel.lift[0].leaf[1] += 1e-6;
    expect(reason(z)).toBe("stored-digest");
  });
  it("refuses a stale obstacle digest", () => {
    const y = structuredClone(clear) as any;
    y.obstacles.clearTo = 45;
    const { digest: _d, ...body } = y;
    y.digest = liftDigestOf(body);
    expect(reason(y)).toBe("obstacle-digest");
  });
  it("has at least 12 mutations", () => expect(cases.length).toBeGreaterThanOrEqual(12));
});

describe("the spatial envelope (spatial-schema.ts)", () => {
  const lift = checkLiftMove(risingButt({ rise: 12, ...DOOR })).witness;
  const crossed = checkCrossedMove(cardanDrive({ ...CARDAN_DEFAULTS, beta: 30, bore: 70 })).witness;
  it("one schema string, both kinds, the same envelope keys", () => {
    expect(lift.schema).toBe("mutiny.spatial/2");
    expect(crossed.schema).toBe("mutiny.spatial/2");
    for (const k of ["schema", "kind", "travel", "travelDigest", "obstacles", "obstacleDigest", "storedDigest", "digest"]) {
      expect(k in lift).toBe(true);
      expect(k in crossed).toBe(true);
    }
    expect(lift.obstacleDigest).toBe(obstacleDigestOf(lift.obstacles));
  });
  it("each checker refuses the other kind", () => {
    expect(reason(crossed as unknown as LiftWitness)).toBe("kind");
    const v = checkCrossedWitness(lift as any);
    expect(!v.ok && v.reason).toBe("kind");
    // A legacy crossed witness (the old string) is still a crossed witness here.
    const { digest: _d, storedDigest: _s, ...old } = { ...crossed, schema: "mutiny.witness.spatial/1" };
    expect(reason(old as unknown as LiftWitness)).toBe("kind");
    // A kind forged to "lift", re-sealed: refused on the kind's content, not accepted.
    const forged = forge(crossed as unknown as LiftWitness, (x) => { x.kind = "lift"; });
    expect(reason(forged)).not.toContain("accepted");
  });
  it("a round-14 lift witness (mutiny.spatial/1) is read and said legacy; a stale one is refused", () => {
    const c = check(round14(lift));
    expect(c.status === "ok" && c.verdict).toBe("clear");
    expect(c.status === "ok" && c.legacy).toMatch("round 14");
    const t = round14(lift) as any; t.travel.lift[0].leaf[1] += 1e-6;
    expect(reason(t)).toBe("digest");
  });
  it("a lift witness written before the envelope (no obstacleDigest) is read and said legacy", () => {
    const { obstacleDigest: _o, digest: _d, ...rest } = round14(lift);
    const old = { ...rest, digest: sha(rest) } as unknown as LiftWitness;
    const c = check(old);
    expect(c.status === "ok" && c.verdict).toBe("clear");
    expect(c.status === "ok" && c.legacy).toMatch("legacy schema");
    expect((check(lift) as { legacy?: string }).legacy).toBeUndefined();
  });
});

describe("verdict parity on fixed seeds", () => {
  it("solver and checker agree, and the closed-form margin's sign is never contradicted", () => {
    let seed = 20261214;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
    const seen = new Set<string>();
    for (let i = 0; i < 24; i++) {
      const d = { rise: 2 + 14 * rnd(), carpet: 6 + 10 * rnd(), gap: 4 + 8 * rnd(), width: 700 + 300 * rnd(), carpetFrom: 60 + 200 * rnd() };
      const m = risingButtMargin(d).margin;
      const a = checkLiftMove(risingButt(d));
      const r = check(a.witness);
      expect(r.status).toBe("ok");
      expect(r.status === "ok" && r.verdict).toBe(a.verdict);
      if (m > 0) expect(a.verdict).not.toBe("blocked");
      if (m < 0) expect(a.verdict).not.toBe("clear");
      if (m > 0.01) expect(a.verdict).toBe("clear");
      if (m < -0.01) expect(a.verdict).toBe("blocked");
      seen.add(a.verdict);
    }
    expect(seen.has("clear") && seen.has("blocked")).toBe(true);
  });

  it("no Blocked or Not proven is ever restated as Clear", () => {
    for (const rise of [6, 7.5, 9.381, 9.3807]) {
      const w = checkLiftMove(risingButt({ rise, ...DOOR })).witness;
      expect(w.obstacles.verdict).not.toBe("clear");
      const attempts = [
        forge(w, (x) => { x.obstacles.verdict = "clear"; }),
        forge(w, (x) => { x.obstacles.verdict = "clear"; x.obstacles.contact = null; }),
        forge(w, (x) => { x.obstacles.verdict = "clear"; x.obstacles.contact = null; x.obstacles.clearTo = 90; }),
      ];
      for (const a of attempts) expect(check(a).status).toBe("rejected");
    }
  });
});

describe("planar results unchanged", () => {
  it("the travel inside a lift witness is certifyChain's own proof, byte for byte", () => {
    const mv = risingButt({ rise: 12, ...DOOR });
    const w = checkLiftMove(mv).witness;
    expect(canonicalJson(w.travel.segments)).toBe(canonicalJson(certifyChain(mv.chain, mv.run).segments));
  });
  it("editing an obstacle leaves the travel digest alone", () => {
    const a = checkLiftMove(risingButt({ rise: 12, ...DOOR })).witness;
    const b = checkLiftMove(risingButt({ rise: 12, carpet: 10.5, gap: 10 })).witness;
    expect(a.travelDigest).toBe(b.travelDigest);
    expect(a.digest).not.toBe(b.digest);
  });
});

describe("speed", () => {
  it("a Set (solve and re-check) runs under 250 ms", () => {
    const times: number[] = [];
    for (const rise of [12, 6, 9.381]) {
      const t0 = performance.now();
      const a = checkLiftMove(risingButt({ rise, ...DOOR }));
      check(a.witness);
      times.push(performance.now() - t0);
    }
    const t0 = performance.now();
    check(checkLiftMove(swingClamp()).witness);
    times.push(performance.now() - t0);
    expect(Math.max(...times)).toBeLessThan(250);
  });
});
