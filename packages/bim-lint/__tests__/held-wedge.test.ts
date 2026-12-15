// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { solveHeldWedge, type HeldWedgeInput, type HeldWedgeWitness } from "../src/geometry/held-wedge";
import { checkHeldWedgeWitness } from "../src/geometry/held-wedge-witness";

const locked: HeldWedgeInput = { angleRad: [0.1, 0.12], mu: [0.23, 0.28], weightN: [90, 100],
  downhillLoadN: [1, 2], releasePullN: [30, 35] };
const slippery: HeldWedgeInput = { ...locked, mu: [0.04, 0.07] };
const outside: HeldWedgeInput = { ...locked, angleRad: [0.1, 0.9] };

describe("held-wedge closed-form proof", () => {
  it("encloses the OpenStax force-balance values at all corners and an independent interior grid", () => {
    // OpenStax University Physics Vol. 1 §6.2: Wsin(a) is downhill, N=Wcos(a).
    // Use the platform trig ONLY as an independent approximate benchmark here.
    const r = solveHeldWedge(locked);
    const b = r.rows.map((row) => row.stored!);
    for (let j = 0; j < 5; j++) for (let k = 0; k < 5; k++) for (let l = 0; l < 5; l++) {
      const a = 0.10 + 0.02 * j / 4, mu = 0.23 + 0.05 * k / 4, w = 90 + 10 * l / 4;
      for (const demand of [1, 2]) for (const pull of [30, 35]) {
        const hold = mu * w * Math.cos(a) - w * Math.sin(a) - demand;
        const analytic = [mu - Math.tan(a), hold, pull - hold];
        analytic.forEach((v, i) => { expect(v).toBeGreaterThanOrEqual(b[i]![0]); expect(v).toBeLessThanOrEqual(b[i]![1]); });
      }
    }
    expect(b[0]![0]).toBeCloseTo(0.23 - Math.tan(0.12), 9);
    expect(b[1]![0]).toBeCloseTo(90 * (0.23 * Math.cos(0.12) - Math.sin(0.12)) - 2, 7);
    expect(b[2]![0]).toBeCloseTo(30 + 1 - 100 * (0.28 * Math.cos(0.10) - Math.sin(0.10)), 7);
    expect(checkHeldWedgeWitness(JSON.parse(JSON.stringify(r)))).toMatchObject({ ok: true, status: ["met", "met", "met"], verdict: "met" });
  });

  it("witnesses a failing specimen although some specimens hold", () => {
    const r = solveHeldWedge({ ...locked, mu: [0.09, 0.30] });
    const first = r.rows[0]!;
    expect(first.stored![1]).toBeGreaterThan(0);
    expect(first.witness!.stored[1]).toBeLessThan(0);
    expect(checkHeldWedgeWitness(r)).toMatchObject({ ok: true, verdict: "short" });
  });

  it("can hold unloaded and still lose its grip under the authored load", () => {
    const r = solveHeldWedge({ ...locked, downhillLoadN: [40, 45] });
    expect(checkHeldWedgeWitness(r)).toMatchObject({ ok: true, status: ["met", "short", "met"] });
  });

  it("distinguishes a staying clamp from a commanded pull that is too weak", () => {
    const r = solveHeldWedge({ ...locked, releasePullN: [0, 2] });
    expect(checkHeldWedgeWitness(r)).toMatchObject({ ok: true, status: ["met", "met", "short"] });
  });

  it("does not infer strict breakaway at a zero-margin endpoint", () => {
    const r = solveHeldWedge({ angleRad: [0, 0], mu: [0.125, 0.25], weightN: [8, 8], downhillLoadN: [0, 0], releasePullN: [2, 2] });
    expect(r.rows[2]!.status).toBe("not_proven");
    expect(checkHeldWedgeWitness(r)).toMatchObject({ ok: true, verified: null, stop: "margin-unresolved", status: ["met", "met", "not_proven"] });
  });

  it("has an empty verified range and no invented values for out-of-domain requests", () => {
    const r = solveHeldWedge(outside);
    expect(r.rows.every((x) => x.stored === null && x.witness === null)).toBe(true);
    expect(checkHeldWedgeWitness(r)).toMatchObject({ ok: true, verified: null, stop: "unsupported-domain" });
  });

  it("requires a real friction band, rejects malformed input, and saves inputs by value", () => {
    const mu: [number, number] = [0.23, 0.28];
    const r = solveHeldWedge({ ...locked, mu });
    mu[0] = 0;
    expect(r.travel.mu).toEqual([0.23, 0.28]);
    expect(solveHeldWedge({ ...locked, mu: [0.2, 0.2] }).verified).toBeNull();
    expect(() => solveHeldWedge({ ...locked, mu: [1, 0] })).toThrow(TypeError);
    expect(() => solveHeldWedge({ ...locked, mu: [0, Infinity] })).toThrow(TypeError);
  });

  it("independently accepts a varied set of zero, maximum, and mixed coefficient/angle specimens", () => {
    for (const angleRad of [[0, 0], [0, 0.5], [0.3, 0.5], [0.499, 0.5]] as const) {
      for (const mu of [[0, 0.001], [0.05, 0.23], [0.23, 0.28], [3, 4]] as const) {
        const r = solveHeldWedge({ ...locked, angleRad, mu, weightN: [1, 1e8] });
        expect(checkHeldWedgeWitness(r).ok).toBe(true);
      }
    }
  });
});

type Writable<T> = T extends object ? { -readonly [K in keyof T]: Writable<T[K]> } : T;
type Edit = (o: Writable<HeldWedgeWitness>) => void;
const hash = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
function reseal(x: Writable<HeldWedgeWitness>) {
  x.travelDigest = hash(x.travel);
  x.obstacleDigest = hash(x.obstacles);
  const { travel, obstacles, digest, storedDigest, ...declared } = x;
  void travel; void obstacles; void digest; void storedDigest;
  x.digest = hash({ ...declared, rows: x.rows.map(({ id, relation, unit, status, limit, witness }) =>
    ({ id, relation, unit, status, limit, witness: witness?.specimen ?? null })) });
  const { digest: d, storedDigest: s, ...stored } = x;
  void d; void s;
  x.storedDigest = hash(stored);
  return x;
}
function edited(input: HeldWedgeInput, edit: Edit) {
  const x = JSON.parse(JSON.stringify(solveHeldWedge(input))) as Writable<HeldWedgeWitness>;
  edit(x);
  return reseal(x);
}
const sameSignCases: readonly [string, Edit][] = [
  ["moves the requested lower angle", (x) => { x.requested[0] -= 0.001; }],
  ["moves the verified upper angle", (x) => { x.verified![1] += 0.01; }],
  ["uses a narrower friction assumption without re-proving", (x) => { x.travel.mu[0] = 0.10; }],
  ["uses a heavier specimen without re-proving", (x) => { x.travel.weightN[1] = 300; }],
  ["raises service load after checking", (x) => { x.travel.downhillLoadN[1] = 39; }],
  ["reduces actuator command after checking", (x) => { x.travel.releasePullN[0] = 1; }],
  ["contracts self-lock error bars", (x) => { x.rows[0]!.stored![0] += 0.001; }],
  ["contracts grip error bars", (x) => { x.rows[1]!.stored![1] -= 0.001; }],
  ["contracts breakaway error bars", (x) => { x.rows[2]!.stored![0] += 0.001; }],
  ["changes a required comparison", (x) => { x.rows[2]!.relation = ">="; }],
  ["changes the force units", (x) => { x.rows[1]!.unit = "ratio"; }],
  ["omits a row", (x) => { x.rows.pop(); }],
  ["swaps row identities", (x) => { [x.rows[0], x.rows[1]] = [x.rows[1]!, x.rows[0]!]; }],
  ["invents a verified overall short", (x) => { x.verdict = "short"; }],
  ["invents an earlier stop", (x) => { x.stop = "unsupported-domain"; }],
];
describe("held-wedge independently rejects re-sealed false receipts", () => {
  it.each(sameSignCases)("%s", (_label, edit) => {
    const result = checkHeldWedgeWitness(edited(locked, edit));
    expect(result).toMatchObject({ ok: false });
    expect(result).not.toMatchObject({ fault: "digest" });
  });

  const badWitnesses: readonly [string, Edit][] = [
    ["mirrors an adverse result to met", (x) => { x.rows[0]!.stored = [0, 1]; x.rows[0]!.status = "met"; x.rows[0]!.witness = null; }],
    ["uses a point beyond the declared specimen box", (x) => { x.rows[0]!.witness!.specimen[0] = 0.16; }],
    ["invents too much witness violation", (x) => { x.rows[0]!.witness!.stored = [-0.1, -0.09]; }],
    ["substitutes a non-corner payload", (x) => { x.rows[0]!.witness!.specimen[2] = 95; }],
    ["says short on non-violating bounds", (x) => { x.rows[0]!.witness!.stored = [0, 1]; }],
    ["removes the actual short witness", (x) => { x.rows[0]!.witness = null; }],
  ];
  it.each(badWitnesses)("%s", (_label, edit) => {
    const result = checkHeldWedgeWitness(edited(slippery, edit));
    expect(result).toMatchObject({ ok: false });
    expect(result).not.toMatchObject({ fault: "digest" });
  });
  it("rejects a verified range for an unsupported model even after resealing", () => {
    expect(checkHeldWedgeWitness(edited(outside, (x) => { x.verified = x.requested; }))).toMatchObject({ ok: false, fault: "range" });
  });
  it("distinguishes a claimed-answer digest from the stored enclosure seal", () => {
    const r = solveHeldWedge(locked);
    const wider = edited(locked, (x) => { x.rows[0]!.stored![0] -= 0.01; });
    expect(wider.digest).toBe(r.digest);
    expect(wider.storedDigest).not.toBe(r.storedDigest);
    expect(checkHeldWedgeWitness(wider).ok).toBe(true);
    const x = { ...wider, storedDigest: r.storedDigest };
    expect(checkHeldWedgeWitness(x)).toMatchObject({ ok: false, fault: "digest" });
  });
});
