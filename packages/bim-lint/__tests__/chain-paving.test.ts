/** @jest-environment node */
/**
 * A paving of a box of driver space (geometry/chain.ts paveChain): every cell certified on one branch,
 * or listed Not proven. Closed forms: a two-link arm's tip by forward kinematics (every cell's tip box
 * holds it at the cell's corners and centre, and the reachable annulus, sampled by inverse
 * kinematics, lies in the tip boxes), a five-bar whose coupler cannot close where its two cranks' pins
 * come within |c − e| of each other (a hole in the middle of the box ringed by a fold: cells there Not
 * proven, the rest certified on one branch, the bars winding a whole turn around the hole). Contact over the paving (geometry/chain-paving.ts): clear and
 * blocked cells against the closed form. The independent checker accepts the solver's pavings and
 * refuses tampered cells, a dropped or doubled cell, another driver box, a cell from the other branch
 * and a false contact claim.
 */
import { paveChain, paveFace, type PaveCell, type PaveCellCertified, type PlanarChain, type Pose } from "../src/geometry/chain";
import { paveContact, type PaveScene } from "../src/geometry/chain-paving";
import { checkChainPaving } from "../src/geometry/chain-witness";

const RAD = Math.PI / 180, DEG = 180 / Math.PI;
type Iv = readonly [number, number];
const mid = (x: Iv) => (x[0] + x[1]) / 2;
const has = (x: Iv, v: number, slop = 1e-12) => x[0] - slop <= v && v <= x[1] + slop;
const lerp = (a: number, b: number, t: number) => a + t * (b - a);
const certified = (cells: readonly PaveCell[]) => cells.filter((c): c is PaveCellCertified => c.state === "certified");
/** The cell's corners and centre, in t. */
const probes = (t: readonly Iv[]) => [[0, 0], [0, 1], [1, 0], [1, 1], [0.5, 0.5]].map(([f, g]) => [lerp(t[0]![0], t[0]![1], f!), lerp(t[1]![0], t[1]![1], g!)] as const);

// A two-link arm over the box shoulder −30°…120°, elbow 20°…150°.
const L1 = 1.2, L2 = 0.8, Q1: Iv = [-30, 120], Q2: Iv = [20, 150];
const arm: PlanarChain = {
  ground: "ground",
  links: [{ id: "ground" }, { id: "upper" }, { id: "fore", corners: [[L2, 0]] }],
  joints: [
    { id: "shoulder", kind: "R", a: "ground", b: "upper", at: { a: [0, 0], b: [0, 0] } },
    { id: "elbow", kind: "R", a: "upper", b: "fore", at: { a: [L1, 0], b: [0, 0] } },
  ],
  driver: "shoulder",
  drivers: [{ joint: "shoulder", from: Q1[0], to: Q1[1] }, { joint: "elbow", from: Q2[0], to: Q2[1] }],
};
const tip = (q1: number, q2: number): [number, number] =>
  [L1 * Math.cos(q1 * RAD) + L2 * Math.cos((q1 + q2) * RAD), L1 * Math.sin(q1 * RAD) + L2 * Math.sin((q1 + q2) * RAD)];
const armStart: Record<string, Pose> = { upper: { x: 0, y: 0, deg: Q1[0] }, fore: { x: L1 * Math.cos(Q1[0] * RAD), y: L1 * Math.sin(Q1[0] * RAD), deg: Q1[0] + Q2[0] } };

// A five-bar: cranks of length √2 at A = (0, 0) and B = (2, 0), bars c = 1.2 from C and e = 1.0 from D
// meeting at P. Over A 5°…85°, B 95°…175° the pins C and D pass through each other at A = 45°,
// B = 135°, crossing at right angles, so where they come within |c − e| = 0.2 of each other the bars
// can't meet: a hole about 8° across in the middle of the box, ringed by a fold where J is singular.
const R5 = Math.SQRT2, c5 = 1.2, e5 = 1.0, A5: Iv = [5, 85], B5: Iv = [95, 175];
const fiveBar: PlanarChain = {
  ground: "ground",
  links: [{ id: "ground" }, { id: "left" }, { id: "right" }, { id: "barL", corners: [[c5, 0]] }, { id: "barR" }],
  joints: [
    { id: "A", kind: "R", a: "ground", b: "left", at: { a: [0, 0], b: [0, 0] } },
    { id: "B", kind: "R", a: "ground", b: "right", at: { a: [2, 0], b: [0, 0] } },
    { id: "C", kind: "R", a: "left", b: "barL", at: { a: [R5, 0], b: [0, 0] } },
    { id: "D", kind: "R", a: "right", b: "barR", at: { a: [R5, 0], b: [0, 0] } },
    { id: "P", kind: "R", a: "barL", b: "barR", at: { a: [c5, 0], b: [e5, 0] } },
  ],
  driver: "A",
  drivers: [{ joint: "A", from: A5[0], to: A5[1] }, { joint: "B", from: B5[0], to: B5[1] }],
};
const pins = (q1: number, q2: number) => ({ C: [R5 * Math.cos(q1 * RAD), R5 * Math.sin(q1 * RAD)] as const, D: [2 + R5 * Math.cos(q2 * RAD), R5 * Math.sin(q2 * RAD)] as const });
const gapCD = (q1: number, q2: number) => { const { C, D } = pins(q1, q2); return Math.hypot(D[0] - C[0], D[1] - C[1]); };
/** P on one side of C → D: side +1 left, −1 right. */
function fivePoint(q1: number, q2: number, side: 1 | -1): [number, number] {
  const { C, D } = pins(q1, q2), dx = D[0] - C[0], dy = D[1] - C[1], L = Math.hypot(dx, dy);
  const along = (c5 * c5 - e5 * e5 + L * L) / (2 * L), h = side * Math.sqrt(c5 * c5 - along * along);
  return [C[0] + (along * dx - h * dy) / L, C[1] + (along * dy + h * dx) / L];
}
function fiveStart(q1: number, q2: number, side: 1 | -1): Record<string, Pose> {
  const { C, D } = pins(q1, q2), P = fivePoint(q1, q2, side);
  return {
    left: { x: 0, y: 0, deg: q1 }, right: { x: 2, y: 0, deg: q2 },
    barL: { x: C[0], y: C[1], deg: Math.atan2(P[1] - C[1], P[0] - C[0]) * DEG },
    barR: { x: D[0], y: D[1], deg: Math.atan2(P[1] - D[1], P[0] - D[0]) * DEG },
  };
}
/** Least and greatest |CD| over a cell, sampled finely (the closed form's own picture). */
function gapRange(t: readonly Iv[]): [number, number] {
  let lo = Infinity, hi = 0;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    const g = gapCD(lerp(A5[0], A5[1], lerp(t[0]![0], t[0]![1], i / 8)), lerp(B5[0], B5[1], lerp(t[1]![0], t[1]![1], j / 8)));
    lo = Math.min(lo, g); hi = Math.max(hi, g);
  }
  return [lo, hi];
}

describe("paving a two-link arm over both joint angles", () => {
  const p = paveChain(arm, { start: armStart });
  const cells = certified(p.cells);

  it("certifies every cell, one branch, joined face to face", () => {
    expect(p.state).toBe("certified");
    expect(cells.length).toBe(p.cells.length);
    expect(p.seed).toBeGreaterThanOrEqual(0);
    expect(p.joins).toBeGreaterThanOrEqual(cells.length - 1);
  });

  it("holds the forward-kinematics tip and the joint angles at every cell's corners and centre", () => {
    for (const c of cells) for (const [t1, t2] of probes(c.t)) {
      const q1 = lerp(Q1[0], Q1[1], t1), q2 = lerp(Q2[0], Q2[1], t2), [x, y] = tip(q1, q2);
      expect(has(c.poses.fore!.box.x, x) && has(c.poses.fore!.box.y, y)).toBe(true);
      expect(has(c.joints.shoulder!, q1, 1e-9) && has(c.joints.elbow!, q2, 1e-9)).toBe(true);
    }
  });

  it("covers the reachable annulus: every tip found by inverse kinematics lies in a certified tip box", () => {
    const rIn = Math.hypot(L1 + L2 * Math.cos(Q2[1] * RAD), L2 * Math.sin(Q2[1] * RAD)), rOut = Math.hypot(L1 + L2 * Math.cos(Q2[0] * RAD), L2 * Math.sin(Q2[0] * RAD));
    let tried = 0;
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
      const r = lerp(rIn, rOut, i / 20), q2 = Math.acos((r * r - L1 * L1 - L2 * L2) / (2 * L1 * L2)) * DEG;
      const q1 = lerp(Q1[0], Q1[1], j / 20), [x, y] = tip(q1, q2), t = [(q1 - Q1[0]) / (Q1[1] - Q1[0]), (q2 - Q2[0]) / (Q2[1] - Q2[0])];
      expect(Math.abs(Math.hypot(x, y) - r)).toBeLessThan(1e-9);
      const home = cells.filter((c) => c.t.every((iv, d) => has(iv, t[d]!)));
      expect(home.length).toBeGreaterThan(0);
      for (const c of home) expect(has(c.poses.fore!.box.x, x, 1e-9) && has(c.poses.fore!.box.y, y, 1e-9)).toBe(true);
      tried++;
    }
    expect(tried).toBe(441);
    // And no tip box strays from the annulus by more than its own size.
    for (const c of cells) {
      const b = c.poses.fore!.box, size = Math.hypot(b.x[1] - b.x[0], b.y[1] - b.y[0]);
      const near = Math.hypot(Math.max(0, b.x[0], -b.x[1]), Math.max(0, b.y[0], -b.y[1]));
      const far = Math.max(...[b.x[0], b.x[1]].flatMap((x) => [b.y[0], b.y[1]].map((y) => Math.hypot(x, y))));
      expect(far).toBeLessThanOrEqual(rOut + size + 1e-9);
      expect(near).toBeLessThanOrEqual(rOut);
      expect(far).toBeGreaterThanOrEqual(rIn - size - 1e-9);
    }
  });

  it("is accepted by the checker, which finds the same joins", () => {
    const v = checkChainPaving(arm, p.cells);
    expect(v).toEqual({ ok: true, certified: cells.length, joins: p.joins, clear: 0, blocked: 0 });
  });
});

describe("paving a five-bar over both cranks, around a hole where it can't close", () => {
  const p = paveChain(fiveBar, { start: fiveStart(A5[0], B5[0], 1), minWidth: 1 / 32 });
  const cells = certified(p.cells), open = p.cells.filter((c): c is Extract<PaveCell, { state: "not-proven" }> => c.state !== "certified");

  it("leaves the cells near the hole Not proven and certifies the rest", () => {
    expect(p.state).toBe("not-proven");
    expect(p.seed).toBeGreaterThanOrEqual(0);
    // A certified cell closes everywhere in it: |CD| > |c − e| throughout.
    for (const c of cells) expect(gapRange(c.t)[0]).toBeGreaterThan(c5 - e5);
    // Every cell that reaches into the hole is Not proven, for a reason (a bind, never a guess).
    const holed = p.cells.filter((c) => gapRange(c.t)[0] < c5 - e5);
    expect(holed.length).toBeGreaterThan(0);
    for (const c of holed) expect(c.state).toBe("not-proven");
    for (const c of open) expect(["bind-or-unresolved", "branch-not-joined"]).toContain(c.reason);
    // Away from the fold the paving gets everything: cells whose pins stay 0.8 apart are all certified
    // (ran: the widest-apart Not proven cell has its pins 0.79 apart at their closest at 1/32, 0.53 at 1/64).
    const far = p.cells.filter((c) => gapRange(c.t)[0] > 0.8);
    expect(far.length).toBeGreaterThan(p.cells.length / 5); // ran: 206 of 861 cells
    for (const c of far) expect(c.state).toBe("certified");
    // The Not proven part is the hole and its rim (ran: 0.43 of the box at 1/32, under 0.25 at 1/64; cells to 1/32 keep
    // this suite quick, and the rim is coarser for it).
    const area = open.reduce((s, c) => s + (c.t[0]![1] - c.t[0]![0]) * (c.t[1]![1] - c.t[1]![0]), 0);
    expect(area).toBeLessThan(0.5);
    expect(area).toBeGreaterThan(0.01);
  });

  it("holds the coupler point of the branch it started on at every certified cell's corners and centre", () => {
    for (const c of cells) for (const [t1, t2] of probes(c.t)) {
      const [x, y] = fivePoint(lerp(A5[0], A5[1], t1), lerp(B5[0], B5[1], t2), 1);
      expect(has(c.poses.barL!.box.x, x, 1e-9) && has(c.poses.barL!.box.y, y, 1e-9)).toBe(true);
    }
  });

  it("winds the bars a whole turn around the hole: some joins are made a turn apart", () => {
    // Neighbours whose stored bar angles differ by about 2π: the same pose, a turn apart.
    let apart = 0;
    for (const a of cells) for (const b of cells) if (a !== b && paveFace(a.t, b.t) && Math.abs(mid(a.u[3 * 2 + 2]!) - mid(b.u[3 * 2 + 2]!)) > Math.PI) apart++;
    expect(apart).toBeGreaterThan(0);
  });

  it("is accepted by the checker: one branch around the hole", () => {
    const v = checkChainPaving(fiveBar, p.cells);
    expect(v.ok).toBe(true);
    if (v.ok) expect(v.certified).toBe(cells.length);
  });

  it("refuses a cell from the other branch, swapped in", () => {
    // On a small patch of the same five-bar, far from the hole (pins at least 0.8 apart): four cells, so the
    // checker's whole-paving pass is quick. The patch paves and checks; one cell from the other branch, swapped in, does not.
    const PA: Iv = [65, 85], PB: Iv = [95, 115], patch: PlanarChain = { ...fiveBar, drivers: [{ joint: "A", from: PA[0], to: PA[1] }, { joint: "B", from: PB[0], to: PB[1] }] };
    for (const q1 of PA) for (const q2 of PB) expect(gapCD(q1, q2)).toBeGreaterThan(0.8);
    const q = paveChain(patch, { start: fiveStart(PA[0], PB[0], 1), grid: 2, minWidth: 1 / 8 });
    expect(q.state).toBe("certified");
    expect(checkChainPaving(patch, q.cells)).toMatchObject({ ok: true, certified: q.cells.length });
    const i = q.cells.findIndex((c, k) => c.state === "certified" && k !== q.seed && c.t[0]![1] - c.t[0]![0] <= 1 / 8);
    const c = q.cells[i]!, w = c.t[0]![1] - c.t[0]![0], tc = c.t.map(mid);
    // The same cell, certified alone on the lower branch: a grid of its width, one cell tried.
    const lower = paveChain(patch, { start: fiveStart(lerp(PA[0], PA[1], tc[0]!), lerp(PB[0], PB[1], tc[1]!), -1), at: tc, grid: 1 / w, minWidth: w, budget: 1 });
    const other = lower.cells.find((x) => x.state === "certified");
    expect(other && other.t.every((iv, d) => iv[0] === c.t[d]![0] && iv[1] === c.t[d]![1])).toBe(true);
    const v = checkChainPaving(patch, q.cells.map((x, k) => (k === i ? other! : x)));
    expect(v).toMatchObject({ ok: false, reason: "unjoined" });
  });
});

describe("the checker refuses tampered pavings", () => {
  const p = paveChain(arm, { start: armStart });
  const i = p.cells.findIndex((c) => c.state === "certified");
  const cell = p.cells[i] as PaveCellCertified;
  const swap = (c: PaveCell) => p.cells.map((x, k) => (k === i ? c : x));

  it("refuses a thinner stored enclosure", () => {
    const u = cell.u.map((x, n) => (n === 5 ? [x[0] + (x[1] - x[0]) / 4, x[1]] as Iv : x));
    expect(checkChainPaving(arm, swap({ ...cell, u }))).toMatchObject({ ok: false, cell: i, reason: "enclosure" });
  });
  it("refuses a box the root does not stay strictly inside", () => {
    const box = cell.box.map((x, n) => (n === 2 ? [mid(cell.u[n]!), x[1]] as Iv : x));
    expect(checkChainPaving(arm, swap({ ...cell, box }))).toMatchObject({ ok: false, cell: i, reason: "krawczyk" });
  });
  it("refuses a cell stretched past its own t box, a dropped cell and a doubled one", () => {
    const wide = { ...cell, t: cell.t.map((x, d) => (d === 0 ? [x[0], x[1] + (x[1] - x[0])] as Iv : x)) };
    expect(checkChainPaving(arm, swap(wide)).ok).toBe(false);
    expect(checkChainPaving(arm, p.cells.filter((_, k) => k !== i))).toMatchObject({ ok: false, reason: "tiling" });
    expect(checkChainPaving(arm, [...p.cells, cell])).toMatchObject({ ok: false, reason: "tiling" });
  });
  it("refuses a Not proven cell's area dressed as certified, and another driver box", () => {
    const moved = { ...arm, drivers: [arm.drivers![0]!, { ...arm.drivers![1]!, to: Q2[1] + 5 }] };
    expect(checkChainPaving(moved, p.cells).ok).toBe(false);
    const single = { ...arm, drivers: undefined };
    expect(checkChainPaving(single, p.cells)).toMatchObject({ ok: false, reason: "bad-input" });
  });
});

describe("contact over the paving: the arm sweeping past a post", () => {
  // A post of radius 0.25 at (0.2, 1.4): the forearm (a bar, a two-point piece) and the upper arm can hit it.
  const post = { x: 0.2, y: 1.4, r: 0.25 };
  const scene: PaveScene = {
    bodies: [{ link: "upper", pieces: [[[0, 0], [L1, 0]]] }, { link: "fore", pieces: [[[0, 0], [L2, 0]]] }],
    obstacles: [{ id: "post", kind: "circle", center: [post.x, post.y], radius: post.r }],
  };
  const p = paveContact(arm, { start: armStart, minWidth: 1 / 128 }, scene);
  /** Distance from the post's centre to the arm (both bars) at one setting: the closed form. */
  const dist = (q1: number, q2: number) => {
    const e: [number, number] = [L1 * Math.cos(q1 * RAD), L1 * Math.sin(q1 * RAD)], t = tip(q1, q2);
    const seg = (a: readonly [number, number], b: readonly [number, number]) => {
      const ex = b[0] - a[0], ey = b[1] - a[1], f = Math.max(0, Math.min(1, ((post.x - a[0]) * ex + (post.y - a[1]) * ey) / (ex * ex + ey * ey)));
      return Math.hypot(a[0] + f * ex - post.x, a[1] + f * ey - post.y);
    };
    return Math.min(seg([0, 0], e), seg(e, t));
  };

  it("finds clear and blocked cells, and both agree with the closed form at corners and centre", () => {
    expect(p.count.clear).toBeGreaterThan(0);
    expect(p.count.blocked).toBeGreaterThan(0);
    for (const c of p.cells) {
      if (c.state !== "certified") continue;
      const ds = probes(c.t).map(([t1, t2]) => dist(lerp(Q1[0], Q1[1], t1), lerp(Q2[0], Q2[1], t2)));
      if (c.contact.verdict === "clear") for (const d of ds) expect(d).toBeGreaterThan(post.r);
      if (c.contact.verdict === "blocked") for (const d of ds) expect(d).toBeLessThan(post.r);
    }
    // Unresolved cells hug the boundary: the closed form changes sign near them.
    for (const c of p.cells) if (c.state === "certified" && c.contact.verdict === "unresolved") {
      const ds = probes(c.t).map(([t1, t2]) => dist(lerp(Q1[0], Q1[1], t1), lerp(Q2[0], Q2[1], t2)) - post.r);
      expect(Math.min(...ds.map(Math.abs))).toBeLessThan(0.1);
    }
  });

  it("is re-proven by the checker, and a false claim is refused", () => {
    const v = checkChainPaving(arm, p.cells, scene);
    expect(v).toMatchObject({ ok: true, clear: p.count.clear, blocked: p.count.blocked });
    const b = p.cells.findIndex((c) => c.state === "certified" && c.contact.verdict === "blocked");
    const clearOne = p.cells.find((c) => c.state === "certified" && c.contact.verdict === "clear") as Extract<typeof p.cells[number], { state: "certified" }>;
    const lie = p.cells.map((c, k) => (k === b ? { ...c, contact: clearOne.contact } : c));
    expect(checkChainPaving(arm, lie, scene)).toMatchObject({ ok: false, cell: b, reason: "contact" });
    const c0 = p.cells.findIndex((c) => c.state === "certified" && c.contact.verdict === "clear");
    const lie2 = p.cells.map((c, k) => (k === c0 ? { ...c, contact: { verdict: "blocked" as const, at: { body: 1, piece: 0, i: 0, j: 1, lambda: 1, obstacle: 0 } } } : c));
    expect(checkChainPaving(arm, lie2, scene)).toMatchObject({ ok: false, cell: c0, reason: "contact" });
    // A claim with no scene to check it against is refused too.
    expect(checkChainPaving(arm, p.cells)).toMatchObject({ ok: false, reason: "contact" });
  });
});

describe("leaves one-driver runs alone", () => {
  it("declines a chain without drivers", () => {
    const p = paveChain({ ...arm, drivers: undefined, joints: arm.joints }, { start: armStart });
    expect(p).toMatchObject({ state: "not-proven", cells: [], reason: "not-square" });
  });
  it("declines a grid that isn't a power of two", () => {
    expect(paveChain(arm, { start: armStart, grid: 3 })).toMatchObject({ state: "not-proven", reason: "not-square" });
  });
});

