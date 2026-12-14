/** @jest-environment node */
/**
 * Moves 3D tier K, carried planes (geometry/carried.ts) and its independent checker (geometry/carried-witness.ts).
 * The standing 3D gate (PLAN-3D-JOINTS-2026-12-14.md):
 *  - closed forms accepted: the jib hook (r cos θ, r sin θ, z), with a traverse and with a tilt, and the luff
 *    cylinder's length by the law of cosines in the slewing plane;
 *  - the centred form of n·p against box-then-project (REVIEW-3D-JOINTS-ADVERSARIAL §C);
 *  - at least 12 tamper mutations, every one re-digested so the content check is what refuses it;
 *  - verdict parity on fixed seeds, solver against checker and against a float separating-axis sweep;
 *  - no Blocked or Not proven ever restated as Clear;
 *  - the planar travel inside is certifyChain's own, byte for byte;
 *  - all of it in plain node in well under 5 s, and a Set under 1.5 s.
 */
import { certifyChain } from "../src/geometry/chain";
import { carriedDigestOf, carriedEnclose, carriedExcess, carriedPoseAt, checkCarriedMove, jibHookAt, luffCylinderLength, sealCarried, slewingJib, type CarriedWitness, type SlewingJibDims } from "../src/geometry/carried";
import { checkCarriedWitness, type CarriedWitnessIn } from "../src/geometry/carried-witness";
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";

type Iv = readonly [number, number];
const has = (x: Iv, v: number, slop = 1e-9) => x[0] - slop * Math.max(1, Math.abs(v)) <= v && v <= x[1] + slop * Math.max(1, Math.abs(v));
const CLEAR: SlewingJibDims = { luffFrom: 12, luffTo: 16, beamZ: 8000, columnRadius: 33500 };
const BEAM_HIT: SlewingJibDims = { ...CLEAR, luffTo: 20, beamZ: 7500 };
const COLUMN_HIT: SlewingJibDims = { ...CLEAR, columnRadius: 32000 };
/** Inside the Not proven band of the beam's far corner (found by bisection on beamZ, solver and checker agree). */
const TIGHT: SlewingJibDims = { ...CLEAR, luffTo: 20, beamZ: 7799.61 };
const check = (w: CarriedWitness) => checkCarriedWitness(w as unknown as CarriedWitnessIn);
function forge(w: CarriedWitness, f: (x: any) => void): CarriedWitness {
  const x = structuredClone(w) as any;
  f(x);
  return sealCarried(x) as CarriedWitness;
}
const reason = (w: CarriedWitness) => { const c = check(w); return c.status === "rejected" ? c.reason : `accepted:${c.verdict}`; };
const hook = (d: SlewingJibDims) => ({ body: { link: "jib", pieces: [] }, point: [d.jib ?? 30000, 0] as const, w: 0 });

describe("closed forms", () => {
  it("the jib hook: every coordinate's enclosure over a cell holds (r cos θ + s, r sin θ, z), both forms", () => {
    for (const d of [CLEAR, { ...CLEAR, traverse: 2500, slewFrom: -100, slewTo: 140 }]) {
      const a = checkCarriedMove(slewingJib(d));
      expect(check(a.witness).status).toBe("ok");
      const t = a.witness.travel;
      for (const c of a.witness.obstacles.cells) {
        for (const [i, axis] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]].entries()) {
          const e = carriedEnclose(t, { ...hook(d), axis: axis as [number, number, number] }, c.from, c.to)!;
          for (const s of [0, 0.25, 0.5, 0.75, 1]) {
            const x = jibHookAt(d, c.from + s * (c.to - c.from))[i]!;
            expect(has(e.centred, x)).toBe(true);
            expect(has(e.naive, x)).toBe(true);
          }
        }
      }
    }
  });

  it("a tilt in the carrier: the hook turned about the plane's normal, in closed form", () => {
    const d: SlewingJibDims = { ...CLEAR, beamZ: 40000 };
    const mv = slewingJib(d);
    const tilt = { ...mv, carrier: { ...mv.carrier, drivers: [...mv.carrier.drivers, { id: "tilt", kind: "tilt" as const, axis: [0, 1, 0] as const, at: [0, 0, 0] as const, from: 0, to: 8 }] } };
    const a = checkCarriedMove(tilt);
    expect(check(a.witness).status).toBe("ok");
    const t = a.witness.travel;
    for (let k = 0; k < 16; k++) {
      const lo = k / 16, hi = (k + 1) / 16;
      const seg = t.segments.find((s) => s.from <= lo && hi <= s.to);
      if (!seg) continue;
      for (const [i, axis] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]].entries()) {
        const e = carriedEnclose(t, { ...hook(d), axis: axis as [number, number, number] }, lo, hi)!;
        for (const s of [0, 0.5, 1]) {
          const tt = lo + s * (hi - lo), J = 30000, phi = ((12 + 4 * tt) * Math.PI) / 180, psi = (8 * tt * Math.PI) / 180, th = ((-60 + 120 * tt) * Math.PI) / 180;
          // In the slewing plane (x radial, z up), turned by ψ about +y: x' = x cos ψ + z sin ψ, z' = −x sin ψ + z cos ψ.
          const x = 1500 + J * Math.cos(phi), z = 2500 + J * Math.sin(phi);
          const xr = x * Math.cos(psi) + z * Math.sin(psi), zr = -x * Math.sin(psi) + z * Math.cos(psi);
          expect(has(e.centred, [xr * Math.cos(th), xr * Math.sin(th), zr][i]!)).toBe(true);
        }
      }
    }
  });

  it("the luff cylinder: every segment's length holds the law of cosines", () => {
    for (const d of [CLEAR, { ...CLEAR, luffFrom: 5, luffTo: 70, beamZ: 60000 }]) {
      const a = checkCarriedMove(slewingJib(d));
      const t = a.witness.travel;
      expect(t.segments.length).toBeGreaterThan(0);
      for (const s of t.segments) for (const u of [0, 0.5, 1]) {
        const tt = s.from + u * (s.to - s.from);
        expect(has(s.joints["cyl"]!, luffCylinderLength(d.luffFrom + tt * (d.luffTo - d.luffFrom)))).toBe(true);
      }
      expect(check(a.witness).status).toBe("ok");
    }
  });

  it("the centred form beats box-then-project: O(h²) against O(h) on a 30 m jib", () => {
    const t = checkCarriedMove(slewingJib(CLEAR)).witness.travel;
    const probe = { ...hook(CLEAR), axis: [0.6, 0.48, 0.64] as const };
    const r64 = carriedExcess(t, probe, 64)!, r256 = carriedExcess(t, probe, 256)!;
    // Naive: a quarter the cell, about a quarter the excess. Centred: about a sixteenth.
    expect(r64.naive / r256.naive).toBeGreaterThan(3);
    expect(r64.centred / r256.centred).toBeGreaterThan(10);
    expect(r256.centred).toBeLessThan(1);
    expect(r256.naive).toBeGreaterThan(100);
  });
});

describe("verdicts", () => {
  it("Clear, Blocked on the beam (where: slew, luff, along the jib), Blocked on the column, Not proven at the beam's corner", () => {
    const clear = checkCarriedMove(slewingJib(CLEAR));
    expect(clear.verdict).toBe("clear");
    expect(clear.verified.clear).toEqual([0, 1]);
    const beam = checkCarriedMove(slewingJib(BEAM_HIT));
    expect(beam.verdict).toBe("blocked");
    expect(beam.contact?.obstacle).toBe("beam");
    expect(beam.contact?.body).toBe(0);
    const slew = beam.contact!.at["slew"]!, luff = beam.contact!.at["heel"]!;
    expect(slew[0]).toBeGreaterThan(9.4); // inside the beam's span of slew
    expect(slew[1]).toBeLessThan(30.7);
    expect(luff[0]).toBeGreaterThan(12);
    expect(beam.contact!.local[0]).toBeGreaterThan(14000); // under the beam, about 16 m out
    expect(beam.contact!.local[0]).toBeLessThan(17000);
    const rb = check(beam.witness);
    expect(rb.status === "ok" && rb.verdict).toBe("blocked");
    expect(beam.verified.clear[1]).toBeLessThanOrEqual(beam.contact!.from);
    const col = checkCarriedMove(slewingJib(COLUMN_HIT));
    expect(col.verdict).toBe("blocked");
    expect(col.contact?.obstacle).toBe("column");
    expect(col.contact?.body).toBe(1); // the load, hung plumb
    expect(check(col.witness).status).toBe("ok");
    const np = checkCarriedMove(slewingJib(TIGHT));
    expect(np.verdict).toBe("not_proven");
    expect(np.stop?.reason).toBe("contact-possible");
    const rn = check(np.witness);
    expect(rn.status === "ok" && rn.verdict).toBe("not_proven");
    expect(rn.status === "ok" && rn.verified.clear).toEqual(np.verified.clear);
  });
});

describe("tamper mutations (each re-digested)", () => {
  const clear = checkCarriedMove(slewingJib({ ...CLEAR, traverse: 2000 })).witness;
  const blocked = checkCarriedMove(slewingJib(BEAM_HIT)).witness;
  const np = checkCarriedMove(slewingJib(TIGHT)).witness;
  const cases: [string, CarriedWitness, (x: any) => void][] = [
    ["a forged driver order", clear, (x) => { x.travel.carrier.drivers.reverse(); }],
    ["a forged rotation", clear, (x) => { const A = x.travel.frames[0].A; A[0] = [A[0][0] + 0.01, A[0][1] + 0.01]; }],
    ["a forged slew range", clear, (x) => { x.travel.carrier.drivers[1].to = 70; }],
    ["a forged derivative bound (segment)", clear, (x) => {
      // Narrow the widest du/dt entry (the cylinder's, which varies over the segment) to its middle.
      const r = x.travel.rates[0], i = r.reduce((b: number, v: Iv, j: number) => (v[1] - v[0] > r[b][1] - r[b][0] ? j : b), 0), m = r[i][0] / 2 + r[i][1] / 2;
      r[i] = [m, m]; }],
    ["a forged derivative bound (cell)", clear, (x) => { const r = x.obstacles.cells[1].rate; r[0] = [r[0][0] + 1, r[0][1] + 1]; }],
    ["a garbage stored Y", clear, (x) => { x.travel.precond = x.travel.precond.map((y: number[][]) => y.map((row) => row.map(() => 1))); }],
    ["a false Clear from Blocked", blocked, (x) => { x.obstacles.verdict = "clear"; x.obstacles.contact = null; x.obstacles.stop = null; }],
    ["a false Clear from Not proven", np, (x) => { x.obstacles.verdict = "clear"; x.obstacles.stop = null; }],
    ["a false Clear: cells stretched to the end", np, (x) => {
      const c = x.obstacles.cells, last = c.at(-1);
      let at = last.to;
      x.travel.segments.forEach((s: any, k: number) => { if (s.to > at) { c.push({ ...last, from: at, to: s.to, seg: k }); at = s.to; } });
      x.obstacles.clearTo = 1; x.obstacles.verdict = "clear"; x.obstacles.stop = null; }],
    ["a false Blocked on a Clear run", clear, (x) => {
      const c = x.obstacles.cells, i = c.findIndex((y: any) => y.to > 0.6), cell = c[i];
      x.obstacles.cells = c.slice(0, i); x.obstacles.clearTo = cell.from;
      x.obstacles.contact = { from: cell.from, to: cell.to, seg: cell.seg, body: 0, link: "jib", piece: 0, obstacle: "beam", opiece: 0, point: [15000, 5500, 8100], at: { traverse: [0, 1], slew: [0, 1], heel: [0, 1] }, local: [15000, 0] };
      x.obstacles.verdict = "blocked"; }],
    ["a forged contact point", blocked, (x) => { const p = x.obstacles.contact.point; x.obstacles.contact.point = [p[0], p[1], p[2] + 1200]; }],
    ["a contact moved before the clear prefix", blocked, (x) => { const c = x.obstacles.contact; x.obstacles.contact = { ...c, from: 0.1, to: 0.11, seg: 0 }; }],
    ["a forged 'where' (the slew)", blocked, (x) => { const s = x.obstacles.contact.at.slew; x.obstacles.contact.at.slew = [s[0] + 5, s[1] + 5]; }],
    ["a contact on the wrong body", blocked, (x) => { x.obstacles.contact.body = 1; }],
    ["a flipped separating axis", clear, (x) => { const s = x.obstacles.cells[0].sep[0]; x.obstacles.cells[0].sep[0] = { axis: s.axis.map((v: number) => -v) }; }],
    ["a cell dropped (a gap)", clear, (x) => { x.obstacles.cells.splice(1, 1); }],
    ["a cell outside its segment", clear, (x) => { x.obstacles.cells[0].seg = x.travel.segments.length - 1; }],
    ["the beam lowered under the claims", clear, (x) => { x.obstacles.obstacles[0].pieces[0].band = [6000, 6900]; }],
    ["a planar segment moved", clear, (x) => { const u = x.travel.segments[0].u; u[2] = [u[2][0] + 0.01, u[2][1] + 0.01]; }],
    ["the travel cut short but still 'certified'", clear, (x) => { x.travel.segments.pop(); x.travel.frames.pop(); x.travel.rates.pop(); x.travel.precond.pop(); }],
    ["a reference pose moved", clear, (x) => { x.travel.reference.poses.jib.deg += 0.5; }],
    ["the plane's axes swapped", clear, (x) => { const p = x.travel.carrier.plane; [p.x, p.y] = [p.y, p.x]; }],
  ];
  for (const [name, base, f] of cases) {
    it(`refuses ${name}`, () => {
      expect(check(base).status).toBe("ok");
      expect(reason(forge(base, f))).not.toContain("accepted");
    });
  }
  it("refuses an edit without re-digesting, and a stale travel digest", () => {
    const x = structuredClone(clear) as any;
    x.obstacles.clearTo = 0.5;
    expect(reason(x)).toBe("obstacle-digest");
    const y = structuredClone(clear) as any;
    y.travel.carrier.drivers[1].to = 61;
    const { digest: _d, ...body } = y;
    y.digest = carriedDigestOf(body);
    expect(reason(y)).toBe("travel-digest");
  });
  it("has at least 12 mutations", () => expect(cases.length).toBeGreaterThanOrEqual(12));
});

describe("clearance from the checker's own boxes (stored numbers never make it more optimistic)", () => {
  const clear = checkCarriedMove(slewingJib(CLEAR)).witness;
  const blocked = checkCarriedMove(slewingJib(BEAM_HIT)).witness;
  const np = checkCarriedMove(slewingJib(TIGHT)).witness;
  const S36 = 2 ** -36, S38 = 2 ** -38, S42 = 2 ** -42;
  const widest = (xs: readonly Iv[]) => xs.reduce((b, v, j) => (v[1] - v[0] > xs[b]![1] - xs[b]![0] ? j : b), 0);
  const narrowLo = (v: Iv, e: number): Iv => [v[0] + e * Math.max(1, Math.abs(v[0])), v[1]];
  /** As round 14 wrote it (mutiny.spatial/1): digest and travelDigest over every number, no obstacleDigest. */
  const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
  function round14(w: CarriedWitness): any {
    const { digest: _d, storedDigest: _s, obstacleDigest: _o, ...x } = structuredClone(w) as any;
    x.schema = "mutiny.spatial/1"; x.travelDigest = sha(x.travel);
    return { ...x, digest: sha(x) };
  }
  it("refuses a stored frame narrowed by less than round 14's 2^-36 slack (2^-38, past the checker's own)", () => {
    for (const w of [clear, blocked, np]) {
      const x = forge(w, (y) => { const A = y.travel.frames[0].A, i = widest(A); A[i] = narrowLo(A[i], S38); });
      expect(S38).toBeLessThan(S36);
      expect(reason(x)).toBe("frame");
    }
  });
  it("round 14's rule would have taken that narrowed frame: its witness reads as legacy and still decides from its own frame", () => {
    const old = round14(clear);
    const A = old.travel.frames[0].A, i = widest(A);
    A[i] = narrowLo(A[i], S38);
    old.travelDigest = sha(old.travel);
    const { digest: _d, ...body } = old;
    old.digest = sha(body);
    const c = check(old);
    expect(c.status === "ok" && c.legacy).toMatch("round 14");
    expect(c.status === "ok" && c.verdict).toBe("clear");
  });
  it("refuses a stored du/dt narrowed by less than the slack, per segment and per cell", () => {
    const x = forge(clear, (y) => { const r = y.travel.rates[0], i = widest(r); r[i] = narrowLo(r[i], S38); });
    expect(reason(x)).toBe("rate");
    const z = forge(clear, (y) => { const r = y.obstacles.cells[0].rate, i = widest(r); r[i] = narrowLo(r[i], S38); });
    expect(reason(z)).toBe("rate");
  });
  it("a planar u narrowed by less than the chain checker's SLACK never flips a verdict (the checker reads it grown)", () => {
    for (const w of [clear, blocked, np]) {
      const before = check(w);
      const x = forge(w, (y) => { for (const sg of y.travel.segments) sg.u = sg.u.map((v: Iv) => [v[0] + S42 * Math.max(1, Math.abs(v[0])), v[1] - S42 * Math.max(1, Math.abs(v[1]))]); });
      const after = check(x);
      if (after.status === "ok") {
        expect(before.status === "ok" && after.verdict).toBe(before.status === "ok" ? before.verdict : "");
        expect(after.verified).toEqual(before.status === "ok" ? before.verified : null);
      }
    }
  });
  it("stored frames and rates widened (any hull of the checker's own) change no decision", () => {
    for (const w of [clear, blocked, np]) {
      const wide = (v: Iv): Iv => [v[0] - 1e-3, v[1] + 1e-3];
      const x = forge(w, (y) => { for (const f of y.travel.frames) { f.A = f.A.map(wide); f.b = f.b.map(wide); } y.travel.rates = y.travel.rates.map((r: Iv[]) => r.map(wide)); for (const c of y.obstacles.cells) c.rate = c.rate.map(wide); });
      const a = check(w), b = check(x);
      expect(b.status).toBe("ok");
      expect(b.status === "ok" && b.verdict).toBe(a.status === "ok" ? a.verdict : "");
      expect(b.status === "ok" && b.verified).toEqual(a.status === "ok" ? a.verified : null);
    }
  });
});

// A float separating-axis sweep, independent of both: two convex prisms overlap iff no face normal or edge-pair axis separates them.
function overlapsAt(d: SlewingJibDims, travel: CarriedWitness["travel"], t: number): string | null {
  const mv = slewingJib(d);
  const pose = carriedPoseAt(travel, mv.bodies, t)!;
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const sub = (a: readonly number[], b: readonly number[]) => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
  for (const p of pose) for (const ob of mv.obstacles) for (const op of ob.pieces) {
    const m = p.verts.length / 2, bv = p.verts, ov = op.band.flatMap((z) => op.foot.map((q) => [q[0], q[1], z]));
    const be = [sub(bv[m]!, bv[0]!), ...Array.from({ length: m }, (_, i) => sub(bv[(i + 1) % m]!, bv[i]!))];
    const k = op.foot.length, oe = [[0, 0, 1], ...Array.from({ length: k }, (_, i) => sub(ov[(i + 1) % k]!, ov[i]!))];
    const axes = [...be.slice(1).map((e) => cross(e, be[0]!)), be[0]!, ...oe.slice(1).map((e) => cross(e, oe[0]!)), [0, 0, 1], ...be.flatMap((e) => oe.map((f) => cross(e, f)))];
    const apart = axes.some((n) => {
      if (Math.hypot(n[0]!, n[1]!, n[2]!) < 1e-9) return false;
      const pr = (v: readonly number[]) => n[0]! * v[0]! + n[1]! * v[1]! + n[2]! * v[2]!;
      const a = bv.map(pr), b = ov.map(pr);
      return Math.max(...a) < Math.min(...b) || Math.max(...b) < Math.min(...a);
    });
    if (!apart) return ob.id;
  }
  return null;
}

describe("verdict parity on fixed seeds", () => {
  it("solver and checker agree; a Clear has no float overlap at 600 sampled poses; a Blocked overlaps where it says", () => {
    let seed = 20261214;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      const d: SlewingJibDims = { luffFrom: 8 + 6 * rnd(), luffTo: 12 + 12 * rnd(), beamZ: 6500 + 2500 * rnd(), columnRadius: 30500 + 4000 * rnd(), columnAt: -40 + 20 * rnd() };
      const a = checkCarriedMove(slewingJib(d));
      const r = check(a.witness);
      expect(r.status).toBe("ok");
      expect(r.status === "ok" && r.verdict).toBe(a.verdict);
      const t = a.witness.travel;
      if (a.verdict === "clear") for (let k = 0; k <= 600; k++) expect(overlapsAt(d, t, k / 600)).toBeNull();
      if (a.verdict === "blocked") expect(overlapsAt(d, t, (a.contact!.from + a.contact!.to) / 2)).toBe(a.contact!.obstacle);
      seen.add(a.verdict);
    }
    expect(seen.has("clear") && seen.has("blocked")).toBe(true);
  });

  it("no Blocked or Not proven is ever restated as Clear", () => {
    for (const d of [BEAM_HIT, COLUMN_HIT, TIGHT]) {
      const w = checkCarriedMove(slewingJib(d)).witness;
      expect(w.obstacles.verdict).not.toBe("clear");
      const attempts = [
        forge(w, (x) => { x.obstacles.verdict = "clear"; }),
        forge(w, (x) => { x.obstacles.verdict = "clear"; x.obstacles.contact = null; }),
        forge(w, (x) => { x.obstacles.verdict = "clear"; x.obstacles.contact = null; x.obstacles.clearTo = 1; }),
      ];
      for (const a of attempts) expect(check(a).status).toBe("rejected");
    }
  });
});

describe("planar results unchanged", () => {
  it("the travel inside a carried witness is certifyChain's own proof, byte for byte", () => {
    for (const d of [CLEAR, BEAM_HIT]) {
      const mv = slewingJib(d);
      const w = checkCarriedMove(mv).witness;
      expect(canonicalJson(w.travel.segments)).toBe(canonicalJson(certifyChain(mv.chain, mv.run).segments));
    }
  });
  it("editing an obstacle leaves the travel digest alone", () => {
    const a = checkCarriedMove(slewingJib(CLEAR)).witness;
    const b = checkCarriedMove(slewingJib({ ...CLEAR, beamZ: 8100 })).witness;
    expect(a.travelDigest).toBe(b.travelDigest);
    expect(a.digest).not.toBe(b.digest);
  });
});

describe("speed", () => {
  it("a Set (solve and re-check) runs under 1.5 s", () => {
    const times: number[] = [];
    for (const d of [CLEAR, BEAM_HIT, COLUMN_HIT, TIGHT]) {
      const t0 = performance.now();
      check(checkCarriedMove(slewingJib(d)).witness);
      times.push(performance.now() - t0);
    }
    expect(Math.max(...times)).toBeLessThan(1500);
  });
});
