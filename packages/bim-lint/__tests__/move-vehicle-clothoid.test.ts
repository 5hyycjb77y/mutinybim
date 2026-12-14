/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSweptPath, checkVehicleMove, clothoidPoser, CLOTHOID_TOL_MM, routeOfftrack, type PathObstacle, type PathSegment, type Vehicle } from "../src";
import { clothoidPiece, startPose } from "../src/geometry/swept-path";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";

// Steering ramps: the rear-axle path's curvature runs linearly (a clothoid). Synthetic vehicles:
// the ROLL.md apparatus (wheelbase 5.8 m, lock 45°, so the least radius is 5.8 m).
const truck: Vehicle = { wheelbase: 5800, track: 2500, maxSteerDeg: 45, layers: [{ id: "body", x: [-2400, 7500], y: [-1300, 1300], z: [300, 2200] }] };
const R = 9000, K = 1 / R;
const origin = { x: 0, y: 0, headingDeg: 0 };
const straight = (length: number): PathSegment => ({ kind: "straight", length });
const arc = (deg: number, radius = R): PathSegment => ({ kind: "arc", radius, side: "left", deg });
const clothoid = (length: number, k0: number, k1: number): PathSegment => ({ kind: "clothoid", length, k0, k1 });
const post = (id: string, x: number, y: number, radius = 0): PathObstacle => ({ id, kind: "post", at: [x, y], radius, z: [0, 1000] });
const drive = (segments: PathSegment[], obstacles: PathObstacle[] = [], vehicle = truck) => checkSweptPath({ vehicle, start: origin, segments, obstacles });
const has = (x: readonly [number, number], v: number) => x[0] <= v && v <= x[1];
/** A left turn of 90° at R: ramp in over Ls, hold the arc, ramp out over Ls (Ls = 0: the instant-lock arc). */
const turn = (Ls: number, lead = 5000, exit = 8000): PathSegment[] => Ls === 0 ? [straight(lead), arc(90), straight(exit)]
  : [straight(lead), clothoid(Ls, 0, K), arc(90 - (Ls / R) * 180 / Math.PI), clothoid(Ls, K, 0), straight(exit)];

/** Fresnel integrals C(z) = ∫₀ᶻ cos(πu²/2) du and S(z), by their power series (independent of the solver). */
function fresnel(z: number) {
  let C = 0, S = 0, t = z; // t = (π/2)^n z^(2n+1) / n!
  for (let n = 0; n < 90; n++) {
    const v = t / (2 * n + 1);
    if (n % 4 === 0) C += v; else if (n % 4 === 1) S += v; else if (n % 4 === 2) C -= v; else S -= v;
    t *= (Math.PI / 2) * z * z / (n + 1);
  }
  return { C, S };
}
/** ∫₀ˢ (cos, sin)(a t²) dt in closed form through C and S. */
const fresnelPath = (a: number, s: number) => { const c = Math.sqrt(Math.PI / (2 * a)), f = fresnel(s * Math.sqrt(2 * a / Math.PI)); return { x: c * f.C, y: c * f.S }; };

/** Float oracle (sampled, not a proof): least distance between the body and a box over a route. */
function sampledMin(segments: PathSegment[], box: { x: [number, number]; y: [number, number] }, step = 2) {
  let x = 0, y = 0, h = 0, min = Infinity;
  const l = truck.layers[0]!;
  const look = () => {
    const body = [[l.x[0], l.y[0]], [l.x[1], l.y[0]], [l.x[1], l.y[1]], [l.x[0], l.y[1]]].map(([bx, by]) => [x + Math.cos(h) * bx! - Math.sin(h) * by!, y + Math.sin(h) * bx! + Math.cos(h) * by!] as const);
    const ins = body.some(([px, py]) => px > box.x[0] && px < box.x[1] && py > box.y[0] && py < box.y[1]);
    const d = ins ? 0 : Math.min(...body.map(([px, py]) => Math.hypot(Math.max(box.x[0] - px, 0, px - box.x[1]), Math.max(box.y[0] - py, 0, py - box.y[1]))));
    min = Math.min(min, d);
  };
  look();
  for (const g of segments) {
    const len = g.kind === "arc" ? g.radius * g.deg * Math.PI / 180 : g.length, n = Math.max(1, Math.ceil(Math.abs(len) / step)), ds = len / n;
    const k = (f: number) => (g.kind === "straight" ? 0 : g.kind === "arc" ? 1 / g.radius : g.k0 + (g.k1 - g.k0) * f);
    for (let i = 0; i < n; i++) {
      const hm = h + ds * (k(i / n) * 3 / 8 + k((i + 1) / n) / 8) ; // heading at the step's midpoint (κ linear)
      x += ds * Math.cos(hm); y += ds * Math.sin(hm); h += ds * (k(i / n) + k((i + 1) / n)) / 2;
      look();
    }
  }
  return min;
}

describe("clothoid segments: closed forms", () => {
  it("the rear axle's clothoid ends where the Fresnel integrals say (series, independent), heading k1·L/2", () => {
    const L = 12000, a = K / (2 * L), r = drive([clothoid(L, 0, K)]), end = r.segments[0]!.end, want = fresnelPath(a, L);
    expect(r.state).toBe("clear");
    expect(has(end.x, want.x)).toBe(true);
    expect(has(end.y, want.y)).toBe(true);
    expect(has(end.h, (K * L) / 2)).toBe(true);
    expect(Math.max(end.x[1] - end.x[0], end.y[1] - end.y[0])).toBeLessThan(1e-6);
    // The front axle, a wheelbase ahead along the heading, sits on the derived curve.
    const fx = want.x + truck.wheelbase * Math.cos((K * L) / 2), fy = want.y + truck.wheelbase * Math.sin((K * L) / 2);
    expect(end.x[0] + truck.wheelbase * end.c[0] - 1e-6).toBeLessThan(fx);
    expect(end.x[1] + truck.wheelbase * end.c[1] + 1e-6).toBeGreaterThan(fx);
    expect(end.y[0] + truck.wheelbase * end.s[0] - 1e-6).toBeLessThan(fy);
    expect(end.y[1] + truck.wheelbase * end.s[1] + 1e-6).toBeGreaterThan(fy);
    // Halfway along, and the steering angle at each end.
    const cp = clothoidPoser(startPose(origin), { kind: "clothoid", length: L, k0: 0, k1: K }), half = cp.point(0.5), wantHalf = fresnelPath(a, L / 2);
    expect(has(half.x, wantHalf.x) && has(half.y, wantHalf.y)).toBe(true);
    expect(r.segments[0]!.steer!.toDeg).toBeCloseTo(Math.atan(5800 / 9000) * 180 / Math.PI, 9);
  });
  it("reversing a clothoid mirrors it: it ends at (−X, Y) heading −k1·|L|/2", () => {
    const L = 8000, want = fresnelPath(K / (2 * L), L), end = drive([clothoid(-L, 0, K)]).segments[0]!.end;
    expect(has(end.x, -want.x) && has(end.y, want.y) && has(end.h, -(K * L) / 2)).toBe(true);
  });
  it("a clothoid of constant curvature is the arc: T1's 200 mm clearance and the same end pose", () => {
    const len = R * Math.PI / 2, a = drive([arc(90)], [post("p", 4500, 3000)]), c = drive([clothoid(len, K, K)], [post("p", 4500, 3000)]);
    expect(c.state).toBe("clear");
    expect(c.clearance[0]!.lower).toBeLessThanOrEqual(200 + 1e-9);
    expect(c.clearance[0]!.lower).toBeGreaterThan(200 - 2 * CLOTHOID_TOL_MM);
    expect(c.clearance[0]!.upper).toBeGreaterThanOrEqual(200 - 1e-9);
    const ea = a.segments[0]!.end, ec = c.segments[0]!.end;
    expect(Math.abs(ec.x[0] - ea.x[0]) + Math.abs(ec.y[0] - ea.y[0])).toBeLessThan(1e-5);
  });
  it("as the ramps shrink to nothing the turn approaches the instant-lock arc (L → 0)", () => {
    let last = Infinity;
    for (const Ls of [1000, 100, 10, 1]) {
      const segs = [clothoid(Ls, 0, K), arc(90 - (Ls / R) * 180 / Math.PI), clothoid(Ls, K, 0)];
      const gap = Math.abs(drive(segs, [post("p", 4500, 3000)]).clearance[0]!.lower - 200);
      expect(gap).toBeLessThan(last);
      expect(gap).toBeLessThan(0.4 * Ls + 2 * CLOTHOID_TOL_MM);
      last = gap;
    }
    expect(last).toBeLessThan(0.35);
  });
});

describe("clothoid segments: the enclosures hold the true motion (sampled against a float integration)", () => {
  it("over random pieces, every sampled pose's body view of a world point and world view of a body corner lies in the piece's second-order enclosure", () => {
    let seed = 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 120; i++) {
      const L = (rnd() < 0.3 ? -1 : 1) * (1000 + rnd() * 15000), k0 = (2 * rnd() - 1) / 5000, k1 = (2 * rnd() - 1) / 5000;
      const h0 = rnd() * 6, start = { x: 1000 * rnd(), y: 1000 * rnd(), headingDeg: h0 * 180 / Math.PI };
      const cp = clothoidPoser(startPose(start), { kind: "clothoid", length: L, k0, k1 });
      const n = 2 ** (1 + Math.floor(rnd() * 6)), j = Math.floor(rnd() * n), a = j / n, b = (j + 1) / n, view = clothoidPiece(cp, a, b);
      const q = { x: -15000 + 30000 * rnd(), y: -15000 + 30000 * rnd() }, c = { x: -3000 + 11000 * rnd(), y: -1500 + 3000 * rnd() };
      const bq = view.toBodyMV({ x: [q.x, q.x], y: [q.y, q.y] }), wc = view.toWorldMV({ x: [c.x, c.x], y: [c.y, c.y] });
      for (let t = 0; t <= 8; t++) {
        // The true pose at φ by a fine float Simpson (independent of the solver's grid).
        const phi = a + (b - a) * t / 8, M = 4000, hh = (f: number) => h0 + L * (k0 * f + (k1 - k0) * f * f / 2);
        let sx = 0, sy = 0;
        for (let k = 0; k <= M; k++) { const f = phi * k / M, wgt = k === 0 || k === M ? 1 : k % 2 ? 4 : 2; sx += wgt * Math.cos(hh(f)); sy += wgt * Math.sin(hh(f)); }
        const x = start.x + L * sx * phi / (3 * M), y = start.y + L * sy * phi / (3 * M), h = hh(phi), ch = Math.cos(h), sh = Math.sin(h);
        const ux = ch * (q.x - x) + sh * (q.y - y), uy = -sh * (q.x - x) + ch * (q.y - y), wx = x + ch * c.x - sh * c.y, wy = y + sh * c.x + ch * c.y;
        const slack = 1e-6;
        expect(ux >= bq.x[0] - slack && ux <= bq.x[1] + slack && uy >= bq.y[0] - slack && uy <= bq.y[1] + slack).toBe(true);
        expect(wx >= wc.x[0] - slack && wx <= wc.x[1] + slack && wy >= wc.y[0] - slack && wy <= wc.y[1] + slack).toBe(true);
      }
    }
  });
});

describe("clothoid segments: the path", () => {
  it("the steering lock binds the tighter end: k1 = 1/5.7 m exceeded, 1/5.8 m unresolved, 1/5.9 m drivable", () => {
    expect(drive([clothoid(4000, 0, 1 / 5700)])).toMatchObject({ state: "not-proven", halt: { reason: "steer-lock-exceeded" }, validTo: 0 });
    expect(drive([clothoid(4000, 1 / 5800, 0)]).halt?.reason).toBe("steer-lock-unresolved");
    expect(drive([clothoid(4000, 1 / 5900, 0)]).state).toBe("clear");
  });
  it("offtracking: ramps that leave a short arc offtrack less than the instant-lock arc's closed form", () => {
    const closed = Math.hypot(R, truck.wheelbase) - R; // 1707.007 mm, the front-axle radius less the rear's
    const instant = routeOfftrack({ vehicle: truck, start: origin, segments: turn(0, 15000, 15000) })!;
    expect(instant.upper).toBeGreaterThanOrEqual(closed);
    expect(instant.upper).toBeLessThan(closed + 10);
    // 13 m ramps leave 7.2° of arc: the rear never settles onto the full offtrack.
    const ramped = routeOfftrack({ vehicle: truck, start: origin, segments: turn(13000, 15000, 15000) })!;
    expect(ramped.upper).toBeLessThan(closed - 50);
    // With a long arc the ramped turn reaches the same steady state: not less (within the bound's slack).
    expect(routeOfftrack({ vehicle: truck, start: origin, segments: turn(6000, 15000, 15000) })!.upper).toBeGreaterThan(closed);
  });
  it("near a kerb: the instant-lock arc clears it, the ramped turn into the same corner hits it", () => {
    const kerb = (X: number): PathObstacle => ({ id: "kerb", kind: "box", x: [X, X + 300], y: [-5000, 40000], z: [0, 400] });
    const instant = drive(turn(0), [kerb(20000)]), ramped = drive(turn(8000), [kerb(20000)]);
    expect(instant.state).toBe("clear");
    expect(instant.clearance[0]!.lower).toBeCloseTo(2258.73, 1);
    expect(ramped.state).toBe("blocked");
    expect(ramped.firstContact).toMatchObject({ obstacle: "kerb", grade: "exact" });
    expect(sampledMin(turn(8000), { x: [20000, 20300], y: [-5000, 40000] })).toBe(0);
    // Two metres further out, the ramped turn clears it; a float sampling agrees (sampled, not a proof).
    const clear = drive(turn(8000), [kerb(22000)]), c = clear.clearance[0]!;
    expect(clear.state).toBe("clear");
    expect(c.upper - c.lower).toBeLessThanOrEqual(CLOTHOID_TOL_MM);
    const sampled = sampledMin(turn(8000), { x: [22000, 22300], y: [-5000, 40000] });
    expect(c.lower).toBeLessThanOrEqual(sampled + 1e-3);
    expect(sampled - c.lower).toBeLessThan(0.5);
  });
});

describe("clothoid segments: checks.move and the independent checker", () => {
  const empty: ModelState = { modelId: "e", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: { L: { id: "L", kind: "level", version: 1, authoredRev: {}, name: "Floor", elevationMm: 0 } as unknown as BimElement } };
  const kerb = (X: number): PathObstacle => ({ id: "kerb", kind: "box", x: [X, X + 300], y: [-5000, 40000], z: [0, 400], clearance: 100 });
  const bollard: PathObstacle = { id: "bollard", kind: "post", at: [9000, 9000], radius: 150, z: [0, 1000], clearance: 100 };
  const turned: PathObstacle = { id: "island", kind: "box", x: [2000, 6000], y: [6000, 6600], z: [0, 300], rotDeg: 20 };
  const go = (X: number) => checkVehicleMove(empty, { kind: "vehicle", vehicle: truck, start: origin, segments: turn(8000), obstacles: [kerb(X), bollard, turned] }, []);
  type Pair = { obstacle: string; lower: number; upper: number; contactAt: number | null };
  type Body = { params: { segments: { k1?: number }[] }; segments: { from: number; pairs: Pair[] }[] };
  function forge(w: MoveWitness, f: (w: Body) => void): MoveWitness {
    const { digest: _d, ...body } = JSON.parse(JSON.stringify(w)) as MoveWitness;
    f(body as unknown as Body);
    return { ...body, digest: witnessDigest(body) };
  }
  const reason = (w: MoveWitness) => { const c = checkWitness(w); return c.status === "rejected" ? c.reason : c.status; };

  it("lists the steering ramp under assumes, and the honest witnesses check (clear and blocked)", () => {
    const clear = go(22000), blocked = go(20000);
    expect(clear.state).toBe("clear");
    expect(clear.proof.assumes.map((a) => a.id)).toEqual(["vehicle-low-speed-kinematic", "vehicle-steer-ramp"]);
    expect(reason(clear.proof.witness)).toBe("ok");
    expect(blocked.state).toBe("blocked");
    expect(reason(blocked.proof.witness)).toBe("ok");
    // A ramp past the lock halts the path; the checker re-derives the halt in its own arithmetic.
    const halted = checkVehicleMove(empty, { kind: "vehicle", vehicle: truck, start: origin, segments: [straight(3000), clothoid(4000, 0, 1 / 5000)], obstacles: [bollard] }, []);
    expect(halted.path.halt?.reason).toBe("steer-lock-exceeded");
    expect(halted.path.validTo).toBe(3000);
    expect(reason(halted.proof.witness)).toBe("ok");
  });
  it("refuses tampered claims: a lower too high, a reached value too low, a false contact, a changed ramp, a ramp past the lock", () => {
    const w = go(22000).proof.witness;
    const onRamp = (b: Body) => b.segments[1]!.pairs.find((p) => p.obstacle === "kerb")!;
    expect(reason(forge(w, (b) => { onRamp(b).lower += 5; }))).toBe("lower");
    expect(reason(forge(w, (b) => { const p = b.segments[3]!.pairs.find((q) => q.obstacle === "kerb")!; p.upper -= 50; }))).toBe("upper");
    expect(reason(forge(w, (b) => { onRamp(b).contactAt = b.segments[1]!.from + 100; }))).toBe("contact");
    expect(reason(forge(w, (b) => { b.params.segments[1]!.k1 = K * 1.1; }))).not.toBe("ok");
    expect(reason(forge(w, (b) => { b.params.segments[1]!.k1 = 1 / 5000; }))).not.toBe("ok");
    const bw = go(20000).proof.witness;
    expect(reason(forge(bw, (b) => { for (const s of b.segments) for (const p of s.pairs) if (p.contactAt !== null) p.contactAt = s.from; }))).toBe("contact");
  });
});
