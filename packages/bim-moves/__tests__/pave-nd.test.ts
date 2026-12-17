/**
 * @jest-environment node
 */
// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import type { PaveChainRequest, PcJoint, PcObstacle, Range } from "../src/geometry/pave-chain";
import { paveNd, type PaveNdFixture, type PaveNdWitness } from "../src/geometry/pave-nd";
import { paveNdFixture, type PaveNdExample } from "../src/geometry/pave-nd-templates";
import { checkPaveNdWitness, paveNdSha } from "../src/geometry/pave-nd-witness";

const full = (f: PaveNdFixture): PaveChainRequest => f.joints.map(j => j.range);
const wall = (x: number, y: number): PcObstacle =>
  ({ id: "wall", kind: "polygon", points: [[x, -1], [y, -1], [y, 1], [x, 1]] });
const rails = (n: number): PaveNdFixture => ({
  joints: Array.from({ length: n }, (_, i): PcJoint =>
    ({ id: "slide-" + i, kind: "P", parent: i - 1, dir: [1, 0], at: [0, 0], range: [0, 1] })),
  grid: Array(n).fill(1), maxLevel: 1,
  pieces: [{ id: "tip", joint: n - 1, points: [[0, 0]] }],
  obstacles: [wall(n + 0.01, n + 1)],
});
const checked = (f: PaveNdFixture, request: PaveChainRequest | null = full(f)) => {
  const a = paveNd(f, request);
  const reader = checkPaveNdWitness(JSON.parse(JSON.stringify(a.witness)), { receiving: f, request });
  expect(reader).toMatchObject({ status: "ok", verdict: a.verdict, row: a.row?.status ?? null, count: a.witness.obstacles.count });
  return a;
};

describe("Paving independent joints in a whole box", () => {
  const ids: PaveNdExample[] = ["M087", "M128", "M147", "M186", "M247", "M280", "M281", "M360"];
  it.each(ids)("%s keeps the declared rigid pieces clear", id => {
    const f = paveNdFixture(id);
    const a = checked(f);
    expect(a).toMatchObject({ verdict: "clear", stop: "certified", row: { status: "met" } });
    expect(a.stats.leaves).toBeLessThanOrEqual(f.maxLeaves!);
  });
  it("bounds a sum of slides, including a contact only at the far corner", () => {
    // Minkowski sum [0,1] ⊕ ... ⊕ [0,1] = [0,4]. Moore, Kearfott & Cloud,
    // Introduction to Interval Analysis (SIAM, 2009), interval addition.
    const f = rails(4);
    expect(checked(f).row?.status).toBe("met");
    expect(checked({ ...f, obstacles: [wall(4, 5)] })).toMatchObject({ verdict: "not_proven", stop: "resolution" });
    expect(checked({ ...f, obstacles: [wall(1.9, 4.1)] })).toMatchObject({ verdict: "blocked", row: { status: "short" } });
  });
  it("uses no rounded volume test beyond the safe-integer limit", () => {
    const f = { ...rails(12), maxLevel: 12 };
    const a = checked(f, null);
    expect(a.stats).toEqual({ evaluated: 1, leaves: 1 });
    expect(checkPaveNdWitness(a.witness)).toMatchObject({
      verified: { total: String(1n << 144n), clear: String(1n << 144n), blocked: "0" },
    });
  });
  it("never needs a 4096-way fanout to subdivide 12 active drivers", () => {
    const f = { ...rails(12), obstacles: [wall(12, 13)], maxLevel: 12, maxLeaves: 3 };
    const a = checked(f);
    expect(a).toMatchObject({ verdict: "not_proven", stop: "leaf-budget", stats: { evaluated: 5, leaves: 3 } });
    expect(a.witness.obstacles.count).toEqual({ clear: 2, blocked: 0, undecided: 1 });
  });
  it("encloses the SCARA tip between analytic bounds over all four drives", () => {
    // Lynch & Park, Modern Robotics (2017), ch. 4, forward kinematics.
    // For three turns a,b,c, x=.45 cos a + .4 cos(a+b) + .105 cos(a+b+c).
    // At ±1° each, .955 cos 3° ≤ x ≤ .955 and |y| ≤ .955 sin 3°.
    const robot = paveNdFixture("M247");
    const f = {
      ...robot, joints: robot.joints.map(j => j.kind === "R" ? { ...j, range: [-1, 1] as const } : j),
      pieces: [{ id: "tip", joint: 3, points: [[0.105, 0] as const] }],
    };
    const r = 3 * Math.PI / 180;
    expect(checked({ ...f, obstacles: [wall(0.9550001, 1)] }).verdict).toBe("clear");
    const side = 0.955 * Math.sin(r) + 0.0001;
    const obstacle: PcObstacle = { id: "tip-keepout", kind: "polygon", points: [
      [0.955 * Math.cos(r) - 0.0001, -side], [0.96, -side], [0.96, side], [0.955 * Math.cos(r) - 0.0001, side],
    ] };
    expect(checked({ ...f, obstacles: [obstacle] }).row?.status).toBe("short");
  });
  it("certifies a scissor in half-angle coordinates against the symmetric-X closed form", () => {
    // scissor.ts, stage equality lemma. H = n L sin θ, sin θ = 2t/(1+t²).
    // For two 1 m stages and t in [1/4,1/2], H spans [16/17,8/5] m.
    const f = (z: number): PaveNdFixture => ({
      joints: [{ kind: "L", id: "X", parent: -1, at: [0, 0], range: [0.25, 0.5] }],
      scissors: [{ joint: 0, stages: 2, armLength: 1 }],
      pieces: [{ id: "top", joint: 0, points: [[0, 0]] }],
      obstacles: [{ kind: "circle", id: "ceiling", center: [0, 0], radius: 1, w: [z, 2] }],
      grid: [1], maxLevel: 3,
    });
    expect(checked(f(1.600001)).row?.status).toBe("met");
    expect(checked(f(1.6)).row?.status).toBe("not_proven");
    expect(checked(f(1.4)).row?.status).toBe("short");
    expect(checked(f(16 / 17 - 1e-6)).stats).toEqual({ evaluated: 1, leaves: 1 });
    expect(paveNd({ ...f(1), joints: [{ ...f(1).joints[0]!, range: [0, 0.5] }] })).toMatchObject({ verdict: "not_proven", stop: "invalid-input" });
  });
  it("uses a guard to prove clearance only", () => {
    const f = { ...rails(4), obstacles: [wall(-1, 5)] };
    expect(checked(f).verdict).toBe("blocked");
    const guarded = { ...f, pieces: [{ ...f.pieces[0]!, envelopeOnly: true }] };
    expect(checked(guarded)).toMatchObject({ verdict: "not_proven", row: { status: "not_proven" } });
  });
  it("rejects a self-crossing pentagram even though all consecutive turns have one sign", () => {
    const f: PaveNdFixture = { ...rails(4), obstacles: [
      { id: "star", kind: "polygon", points: [[0, 3], [-2, -2], [3, 1], [-3, 1], [2, -2]] },
    ] };
    const a = paveNd(f);
    expect(a.stop).toBe("invalid-input");
    expect(checkPaveNdWitness(a.witness)).toMatchObject({ status: "rejected", reason: "inputs" });
  });
});

// The point belongs only to joint 3. Its siblings must never be subdivided.
// x in [0,4], wall (.25,1.75). Leaves [0,.5], [.5,1], [1,1.5], [1.5,2], [2,4].
const base = rails(4);
const branch: PaveNdFixture = {
  ...base, joints: [...base.joints.slice(0, 3), { ...base.joints[3]!, parent: -1, range: [0, 4] }],
  maxLevel: 3, obstacles: [wall(0.25, 1.75)],
};
const subbox = (interval: Range) => [...full(branch).slice(0, 3), interval];
const receipt = paveNd(branch, subbox([0.8, 1.1])).witness;

// Recompute all seals after editing. A rejection should identify a failed
// proof obligation, not merely an old checksum.
const sha = (x: unknown) => "sha256:" + sha256HexOf(canonicalJson(x));
function reseal(w: any) {
  const { tree, rowNode, count, ...claims } = w.obstacles;
  w.travelDigest = sha(w.travel);
  w.obstacleDigest = sha(claims);
  const { digest, storedDigest, ...data } = w;
  const { travel, obstacles, ...declared } = data;
  w.digest = sha(declared);
  w.storedDigest = sha(data);
  return w;
}
const copy = (w: PaveNdWitness = receipt) => JSON.parse(JSON.stringify(w));
describe("Independent box requirements and spatial seals", () => {
  it("witnesses a blocked sub-box and an unrelated clear sub-box on the same paving", () => {
    const a = checked(branch, subbox([0.8, 1.1])), b = checked(branch, subbox([2.4, 3]));
    expect(a.witness.obstacles).toMatchObject({ row: { status: "short" }, rowNode: 4, count: { clear: 1, blocked: 2, undecided: 2 } });
    expect(b).toMatchObject({ verdict: "blocked", row: { status: "met" } });
    expect(b.witness.travelDigest).toEqual(a.witness.travelDigest);
    expect(b.witness.obstacleDigest).not.toEqual(a.witness.obstacleDigest);
    expect(checked(branch, subbox([3, 5])).row).toMatchObject({ status: "not_proven", reason: "outside" });
    expect(checked(branch, subbox([0.1, 0.4])).row?.status).toBe("not_proven");
    expect(checked(branch, []).row?.reason).toBe("invalid-request");
    expect(checked(rails(4), new Array<Range>(4)).row).toMatchObject({ status: "not_proven", reason: "invalid-request" });
  });
  it("names the same declared answer for another sound separating axis", () => {
    expect(paveNdSha(receipt.travel)).toBe(receipt.travelDigest);
    const alternative = copy();
    alternative.obstacles.tree[8].axes[0] = 4; // wall edge 1, normal in x
    reseal(alternative);
    expect(alternative.digest).toBe(receipt.digest);
    expect(alternative.storedDigest).not.toBe(receipt.storedDigest);
    expect(checkPaveNdWitness(alternative)).toMatchObject({ status: "ok", row: "short" });
  });
});

describe("Independent reader rejects edited receipts", () => {
  const changes: [string, string, (w: any) => void][] = [
    ["missing root tail", "coverage", w => w.obstacles.tree.pop()],
    ["extra leaf", "coverage", w => w.obstacles.tree.push(w.obstacles.tree[8])],
    ["illegal split", "split", w => { w.obstacles.tree[0] = 4; }],
    ["past finest level", "split", w => { w.obstacles.tree[3] = 3; }],
    ["budget exceeded", "budget", w => { w.travel.maxLeaves = 1; }],
    ["axis omitted", "separator", w => { w.obstacles.tree[8].axes = []; }],
    ["nonseparating axis", "separator", w => { w.obstacles.tree[8].axes = [2]; }],
    ["zero axis", "separator", w => { w.obstacles.tree[8].axes = [[0, 0]]; }],
    ["blocked recast clear", "separator", w => { w.obstacles.tree[4] = w.obstacles.tree[8]; }],
    ["clear recast blocked", "contact", w => { w.obstacles.tree[8] = w.obstacles.tree[4]; }],
    ["bad index", "contact", w => { w.obstacles.tree[4].contact[1] = 1; }],
    ["point off body", "contact", w => { w.obstacles.tree[4].contact[3] = 9; }],
    ["guard made solid", "contact", w => { w.obstacles.pieces[0].envelopeOnly = true; }],
    ["stated stop", "answer", w => { w.obstacles.stop = "certified"; }],
    ["verdict", "answer", w => { w.obstacles.verdict = "clear"; }],
    ["contact pair", "answer", w => { w.obstacles.hit = ["other", "wall"]; }],
    ["met row", "row", w => { w.obstacles.row.status = "met"; }],
    ["row witness", "row", w => { w.obstacles.rowNode = 8; }],
    ["row reason", "row", w => { w.obstacles.row.reason = "clear"; }],
    ["leaf count", "count", w => { w.obstacles.count.clear++; }],
    ["made-up halt", "refine", w => { w.obstacles.tree[3].reason = "leaf-budget"; }],
    ["wrong parent", "inputs", w => { w.travel.joints[3].parent = 3; }],
    ["zero slide", "inputs", w => { w.travel.joints[3].dir = [0, 0]; }],
    ["invalid scissor", "inputs", w => { w.travel.scissors = [{ joint: 3, armLength: 1, stages: 2 }]; }],
    ["missing assumption", "schema", w => w.assumes.pop()],
    ["wrong kind", "schema", w => { w.kind = "lift"; }],
  ];
  it.each(changes)("%s", (_, reason, edit) => {
    const w = copy();
    edit(w);
    expect(checkPaveNdWitness(reseal(w))).toMatchObject({ status: "rejected", reason });
  });
  it.each(["travelDigest", "obstacleDigest", "digest", "storedDigest"])("checks %s", name => {
    const w = copy();
    w[name] = "sha256:" + "0".repeat(64);
    expect(checkPaveNdWitness(w).status).toBe("rejected");
  });
  it("detects a changed scene", () => {
    const receiving = { ...branch, obstacles: [wall(0, 1)] };
    expect(checkPaveNdWitness(receipt, { receiving })).toEqual({ status: "rejected", reason: "stale" });
  });
  it("detects a changed request", () => {
    expect(checkPaveNdWitness(receipt, { receiving: branch, request: subbox([3, 4]) })).toEqual({ status: "rejected", reason: "stale" });
  });
});
