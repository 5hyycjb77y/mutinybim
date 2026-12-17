/** @jest-environment node */
import { certifyFold, type FoldLeaves, type FoldSegment } from "../src/geometry/fold";
import { checkFoldWitness } from "../src/geometry/fold-witness";

const LEAF = 1.0668;
const door = (e: number): FoldLeaves => ({ a: LEAF, b: LEAF, e });
const RAD = Math.PI / 180;
const clone = (s: FoldSegment[]) => s.map((x) => ({ ...x }));
let good: FoldSegment[];
beforeAll(() => {
  const proof = certifyFold(door(0.04), 88);
  if (proof.state !== "certified") throw new Error("fold fixture did not certify");
  good = proof.segments;
});

it("accepts the solver's output, certified and honestly halted", () => {
  expect(checkFoldWitness(door(0.04), good)).toEqual({ ok: true, toDeg: 88, segments: good.length });
  for (const e of [-0.005, -0.02, -0.06]) {
    const p = certifyFold(door(e), 89.5);
    expect(p.state).toBe("not-proven");
    const v = checkFoldWitness(door(e), p.segments);
    expect(v.ok).toBe(true);
    if (v.ok && p.state === "not-proven") expect(v.toDeg).toBe(p.certifiedToDeg);
  }
});

it("rejects a tampered box", () => {
  const i = Math.floor(good.length / 2), s = clone(good), w = s[i]!.box[1] - s[i]!.box[0];
  s[i] = { ...s[i]!, box: [s[i]!.box[0] + 0.75 * w, s[i]!.box[1] + 0.75 * w] }; // root no longer inside
  expect(checkFoldWitness(door(0.04), s)).toMatchObject({ ok: false, segment: i });
  const t = clone(good);
  t[i] = { ...t[i]!, box: [t[i]!.box[0] + 0.3 * w, t[i]!.box[1] - 0.3 * w] }; // narrower than the enclosure
  expect(checkFoldWitness(door(0.04), t)).toMatchObject({ ok: false, segment: i });
  const u = clone(good); // a stored enclosure that misses the root
  u[i] = { ...u[i]!, far: [u[i]!.far[1], u[i]!.far[1] + 1e-3] };
  expect(checkFoldWitness(door(0.04), u)).toEqual({ ok: false, segment: i, reason: "far" });
  const v = clone(good); // a stored end that misses the root at the stop angle
  v[i] = { ...v[i]!, end: [v[i]!.end[1] + 1e-9, v[i]!.end[1] + 2e-9] };
  expect(checkFoldWitness(door(0.04), v)).toMatchObject({ ok: false, segment: i });
  console.log(JSON.stringify({ segments: good.length, rejected: [s, t, u, v].map((x) => checkFoldWitness(door(0.04), x)) }));
});

it("rejects a gap between segments, a late start and a swapped branch", () => {
  const s = clone(good);
  s[3] = { ...s[3]!, fromDeg: s[3]!.fromDeg + 1e-6 };
  expect(checkFoldWitness(door(0.04), s)).toEqual({ ok: false, segment: 3, reason: "gap" });
  expect(checkFoldWitness(door(0.04), good.slice(1))).toEqual({ ok: false, segment: 0, reason: "start" });
  expect(checkFoldWitness(door(0.04), [...good.slice(0, 3), ...good.slice(4)])).toEqual({ ok: false, segment: 3, reason: "gap" });
  // The other branch (far edge reflected past the jamb leaf tip) fails the join even if a segment checks alone.
  const k = door(0.04), j = 5, seg = good[j]!;
  const other = (deg: number) => k.a * Math.cos(deg * RAD) - Math.sqrt(k.b ** 2 - (k.e - k.a * Math.sin(deg * RAD)) ** 2);
  const mid = other((seg.fromDeg + seg.toDeg) / 2), w = seg.box[1] - seg.box[0];
  const swapped = clone(good);
  swapped[j] = { ...seg, box: [mid - w / 2, mid + w / 2] };
  expect(checkFoldWitness(k, swapped).ok).toBe(false);
});

it("rejects a segment pushed past the bind", () => {
  const k = door(-0.02), bindDeg = Math.asin((k.b + k.e) / k.a) / RAD;
  const p = certifyFold(k, 88);
  const s = clone(p.segments), last = s.at(-1)!;
  for (const to of [bindDeg + 0.01, bindDeg + 1, 88]) {
    s[s.length - 1] = { ...last, toDeg: to };
    expect(checkFoldWitness(k, s)).toMatchObject({ ok: false, segment: s.length - 1 });
  }
  // Pushing the last good segment's stop just short of the bind with the same box also fails:
  // the stored box no longer contracts, so a solver cannot extend a proof by editing angles.
  s[s.length - 1] = { ...last, toDeg: (last.toDeg + bindDeg) / 2 };
  expect(checkFoldWitness(k, s).ok).toBe(false);
});
