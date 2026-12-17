// SPDX-License-Identifier: Apache-2.0
/** Standalone reader for the synthetic five-driver moving canopy. Zero imports. */
function sortKeys(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(sortKeys);
  if (x !== null && typeof x === "object") {
    return Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([k, v]) => [k, sortKeys(v)]));
  }
  return x;
}
const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
function sha256Hex(s: string): string {
  const msg = new TextEncoder().encode(s), n = ((msg.length + 9 + 63) >> 6) << 6, b = new Uint8Array(n);
  b.set(msg); b[msg.length] = 0x80;
  const dv = new DataView(b.buffer), bits = msg.length * 8;
  dv.setUint32(n - 8, Math.floor(bits / 2 ** 32)); dv.setUint32(n - 4, bits >>> 0);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = new Uint32Array(64);
  const rot = (x: number, r: number) => (x >>> r) | (x << (32 - r));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + 4 * i);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!, y = w[i - 2]!;
      w[i] = (w[i - 16]! + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7]! + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10))) >>> 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K256[i]! + w[i]!) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0; h[1] = (h[1]! + bb) >>> 0; h[2] = (h[2]! + c) >>> 0; h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0; h[5] = (h[5]! + f) >>> 0; h[6] = (h[6]! + g) >>> 0; h[7] = (h[7]! + hh) >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, "0")).join("");
}
/** "sha256:" + hex of the canonical JSON (keys sorted). */
const sha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;


type I = readonly [number, number];
export type MovingFlexBox = readonly [I, I, I];
export type MovingFlexDrivers = readonly [I, I, I, I, I];
export interface MovingFlexFixture {
  readonly drivers: MovingFlexDrivers;
  readonly allowanceM: number;
  readonly strokeM: I;
  readonly obstacle: MovingFlexBox | null;
  /** This is a declared constitutive law, not a measured or rated force. */
  readonly force?: { readonly stiffnessNPerM: I; readonly restM: number; readonly bandN: I };
}
export type MovingFlexGrade = "met" | "short" | "not proven";
type RowId = "clearance" | "minimum stroke" | "maximum stroke" | "minimum force" | "maximum force";
export interface MovingFlexRow {
  readonly id: RowId;
  readonly relation: ">=" | "<=" | ">";
  readonly limit: number;
  readonly band: I | null;
  readonly grade: MovingFlexGrade;
  /** Driver corner witnessing a strict violation of a row. Clearance has no inner body. */
  readonly edge: "low" | "high" | null;
}
export interface MovingFlexAnswer {
  readonly schema: "mutiny.spatial/2";
  readonly model: "synthetic-m146-origin-band/v1";
  readonly fixture: MovingFlexFixture;
  readonly requested: MovingFlexDrivers;
  readonly verified: MovingFlexDrivers | null;
  readonly envelopeM: MovingFlexBox;
  readonly rows: readonly MovingFlexRow[];
  readonly verdict: "Clear" | "Not proven";
  readonly stop: string | null;
}
export interface MovingFlexReceipt extends MovingFlexAnswer {
  readonly declaredDigest: string;
  readonly storedDigest: string;
}
function declared(a: Pick<MovingFlexAnswer, "schema" | "model" | "fixture" | "requested" | "verified" | "rows" | "verdict" | "stop">) {
  return sha({
    schema: a.schema, model: a.model, input: a.fixture,
    answer: { requested: a.requested, verified: a.verified, verdict: a.verdict, stop: a.stop,
      rows: a.rows.map(({ id, relation, limit, grade }) => ({ id, relation, limit, grade })) },
  });
}
export const sealMovingFlex = (answer: MovingFlexAnswer): MovingFlexReceipt => {
  const record = { ...answer, declaredDigest: declared(answer) };
  return { ...record, storedDigest: sha(record) };
};

const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const fields = (o: Record<string, unknown>, names: readonly string[]) =>
  Object.keys(o).length === names.length && names.every(k => Object.prototype.hasOwnProperty.call(o, k));
const finite = (x: unknown): x is number => typeof x === "number" && Math.abs(x) <= 1e6;
const range = (x: unknown): x is I => Array.isArray(x) && x.length === 2 &&
  finite(x[0]) && finite(x[1]) && x[0] <= x[1];
const isBox = (x: unknown): x is MovingFlexBox => Array.isArray(x) && x.length === 3 && x.every(range);
export const MOVING_FLEX_DOMAIN: MovingFlexDrivers = [[0, 720], [-80, 80], [-4, 6], [1, 3], [0, 720]];
export function isMovingFlexFixture(x: unknown): x is MovingFlexFixture {
  if (!obj(x) || !fields(x, "force" in x ? ["drivers", "allowanceM", "strokeM", "obstacle", "force"] :
    ["drivers", "allowanceM", "strokeM", "obstacle"])) return false;
  if (!Array.isArray(x.drivers) || x.drivers.length !== 5 ||
    !x.drivers.every((r, i) => range(r) && r[0] >= MOVING_FLEX_DOMAIN[i]![0] && r[1] <= MOVING_FLEX_DOMAIN[i]![1]) ||
    !finite(x.allowanceM) || x.allowanceM < 0 || x.allowanceM > 10 ||
    !range(x.strokeM) || x.strokeM[0] < 0 || (x.obstacle !== null && !isBox(x.obstacle))) return false;
  if (!("force" in x)) return true;
  const f = x.force;
  return obj(f) && fields(f, ["stiffnessNPerM", "restM", "bandN"]) &&
    range(f.stiffnessNPerM) && f.stiffnessNPerM[0] >= 0 && f.stiffnessNPerM[1] <= 1000 &&
    finite(f.restM) && f.restM >= 0 && f.restM <= 100 && range(f.bandN);
}
const point = (x: number): I => [x, x];
const widen = (lo: number, hi: number): I => [
  lo - (Math.abs(lo) * 2.22e-16 + Number.MIN_VALUE),
  hi + (Math.abs(hi) * 2.22e-16 + Number.MIN_VALUE),
];
const sum = (a: I, b: I) => widen(a[0] + b[0], a[1] + b[1]);
const neg = (a: I): I => [-a[1], -a[0]];
function times(a: I, b: I): I {
  const corners = a.flatMap(x => b.map(y => x * y));
  return widen(Math.min(...corners), Math.max(...corners));
}
const pi: I = [3.141592653589793, 3.1415926535897936];
// These exact mathematical constants enclose π/180, π/360, and 1/36000.
const rad: I = [0.01745329251994329, 0.017453292519943302];
const ringRad: I = [0.008726646259971644, 0.008726646259971651];
const jackFactor: I = [0.00002777777777777777, 0.000027777777777777787];

function trigPoint(x: number, sin: boolean): I {
  // |x|<1 in the supported domain. Interval Taylor sum followed by a
  // uniform remainder: omitting terms of degree >= 16 costs < 1e-13.
  let term = sin ? point(x) : point(1), acc = term;
  const minusSquare = neg(times(point(x), point(x)));
  for (let k = 1; k <= 7; k++) {
    const den = (2 * k) * (sin ? 2 * k + 1 : 2 * k - 1);
    term = times(times(term, minusSquare), widen(1 / den, 1 / den));
    acc = sum(acc, term);
  }
  return sum(acc, [-1e-13, 1e-13]);
}
const sin = (x: I): I => [trigPoint(x[0], true)[0], trigPoint(x[1], true)[1]];
function cos(x: I): I {
  const far = Math.max(Math.abs(x[0]), Math.abs(x[1]));
  const near = x[0] <= 0 && x[1] >= 0 ? 0 : Math.min(Math.abs(x[0]), Math.abs(x[1]));
  return [trigPoint(far, false)[0], Math.min(1, trigPoint(near, false)[1])];
}
function recreate(f: MovingFlexFixture): MovingFlexBox {
  const [wheel, ring, tilt, e, screw] = f.drivers;
  const x = times(times(wheel, pi), widen(1 / 720, 1 / 720)), z = point(1.5);
  const t = times(tilt, rad), r = times(ring, ringRad), j = times(screw, jackFactor);
  const signedReach = sum(times(e, cos(t)), times(j, sin(t)));
  const end: MovingFlexBox = [
    sum(x, times(cos(r), signedReach)),
    times(sin(r), signedReach),
    sum(z, sum(times(j, cos(t)), times(neg(e), sin(t)))),
  ];
  const a: MovingFlexBox = [x, point(0), z];
  return a.map((h, i) => {
    const b = end[i]!;
    return sum([Math.min(h[0], b[0]), Math.max(h[1], b[1])], [-f.allowanceM, f.allowanceM]);
  }) as unknown as MovingFlexBox;
}
function axial(e: I, screw: I): I {
  // The common rotation preserves Euclidean length exactly, even though the
  // world-coordinate bounding boxes do not preserve anchor correlation.
  const j = times(screw, jackFactor), len = sum(times(e, e), times(j, j));
  return widen(Math.sqrt(Math.max(0, len[0])), Math.sqrt(len[1]));
}
const force = (x: I, f: NonNullable<MovingFlexFixture["force"]>) =>
  times(f.stiffnessNPerM, sum(x, point(-f.restM)));
function gap(a: MovingFlexBox, b: MovingFlexBox): I {
  const axes = a.flatMap(([lo, hi], i) => [sum(point(lo), point(-b[i]![1])), sum(point(b[i]![0]), point(-hi))]);
  return [Math.max(...axes.map(r => r[0])), Math.max(...axes.map(r => r[1]))];
}
const contains = (holder: I, actual: I) => holder[0] <= actual[0] && holder[1] >= actual[1];
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
const satisfies = (r: I, op: MovingFlexRow["relation"], limit: number) =>
  op === ">=" ? r[0] >= limit : op === "<=" ? r[1] <= limit : r[0] > limit;

export function checkMovingFlexWitness(input: unknown): input is MovingFlexReceipt {
  try {
    if (!obj(input) || !fields(input, ["schema", "model", "fixture", "requested", "verified",
      "envelopeM", "rows", "verdict", "stop", "declaredDigest", "storedDigest"])) return false;
    const { declaredDigest, storedDigest, ...a } = input;
    if (a.schema !== "mutiny.spatial/2" || a.model !== "synthetic-m146-origin-band/v1" ||
      !isMovingFlexFixture(a.fixture) || !isBox(a.envelopeM) || !Array.isArray(a.rows) ||
      storedDigest !== sha({ ...a, declaredDigest }) || !same(a.fixture.drivers, a.requested)) return false;
    const f = a.fixture, b = a.envelopeM, actualBox = recreate(f);
    if (!b.every((v,i) => contains(v, actualBox[i]!))) return false;
    const [, , , e, screw] = f.drivers, span = axial(e, screw);
    const lo = axial(point(e[0]), point(screw[0])), hi = axial(point(e[1]), point(screw[1]));
    const expect: readonly (readonly [RowId, MovingFlexRow["relation"], number, I | null, I | null, I | null])[] = [
      ["clearance", ">", 0, f.obstacle ? gap(b, f.obstacle) : null, null, null],
      ["minimum stroke", ">=", f.strokeM[0], span, lo, hi],
      ["maximum stroke", "<=", f.strokeM[1], span, lo, hi],
      ...(f.force ? [
        ["minimum force", ">=", f.force.bandN[0], force(span, f.force), force(lo, f.force), force(hi, f.force)],
        ["maximum force", "<=", f.force.bandN[1], force(span, f.force), force(lo, f.force), force(hi, f.force)],
      ] as const : []),
    ];
    if (a.rows.length !== expect.length) return false;
    for (let i = 0; i < expect.length; i++) {
      const [id, op, limit, enclosure, low, high] = expect[i]!, row: unknown = a.rows[i];
      if (!obj(row) || !fields(row, ["id", "relation", "limit", "band", "grade", "edge"]) ||
        row.id !== id || row.relation !== op || row.limit !== limit) return false;
      if (row.grade === "met") {
        if (row.edge !== null || !enclosure || !range(row.band) ||
          !contains(row.band, enclosure) || !satisfies(row.band, op, limit)) return false;
      } else if (row.grade === "short") {
        const corner = row.edge === "low" ? low : row.edge === "high" ? high : null;
        if (op === ">" || !corner || !range(row.band) || !contains(row.band, corner) ||
          !(op === ">=" ? row.band[1] < limit : row.band[0] > limit)) return false;
      } else if (row.grade !== "not proven" || row.band !== null || row.edge !== null) return false;
    }
    if (declaredDigest !== declared(a as unknown as MovingFlexAnswer)) return false;
    const clear = a.rows[0].grade === "met";
    if (a.verdict !== (clear ? "Clear" : "Not proven")) return false;
    const accepted = a.rows.every(r => r.grade === "met");
    return (accepted ? same(a.verified, f.drivers) : a.verified === null) &&
      a.stop === (accepted ? null : !f.obstacle ? "missing declared obstacle" :
        !clear ? "outer BAND overlap or boundary" : "axial requirement not met");
  } catch {
    return false;
  }
}
