// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for the going train (going.ts, witness schema `mutiny.going-train/1`).
 *
 * ZERO IMPORTS. Its own exact rationals (BigInt), its own canonical JSON and SHA-256, its own π enclosure. From the
 * declared fixture and the escapement's count alone it re-derives, and compares with the claims:
 *
 *  1. The escapement: the embedded escapement witness's own digest (this file's SHA-256), its fixture the train's, and
 *     its stop and count. When the caller passes the escapement's own reader (escapement-witness.ts, also zero-import)
 *     the escapement is re-derived cell by cell too; without it, the escapement is digest-checked only (said so).
 *  2. The ratios: escape turns per centre turn Π Z/z, and the motion work Π z/Z, from the tooth counts.
 *  3. The rates: escape, minute and hour turns an hour over the declared period, 3600·10⁶·c/(T·Nₑ)·…, exactly.
 *  4. The drift per day of each hand, the tolerance horizon (t₁ = E/max|r|, t₂ = E/min|r|), the stop and the
 *     verified range (floored onto the 2^-30 grid).
 *  5. Each mesh: the standard centre distance m(Z + z)/2, the depth loss, the backlash band opened by 2Δa·91/250,
 *     and its play carried to its hand in minutes of arc (π between 3.14159265358979 and 3.14159265358980).
 *  6. The rows and the verdict.
 */
export type GoingTrainFault = "schema" | "digest" | "escapement" | "fixture" | "ratio" | "drift" | "mesh" | "play" | "stop" | "range" | "rows" | "verdict" | "claims";
export type GoingTrainCheck =
  | { readonly ok: true; readonly stop: string; readonly verdict: string; readonly verified: readonly [number, number]; readonly status: readonly string[]; readonly escapement: "re-read" | "digest-only" }
  | { readonly ok: false; readonly fault: GoingTrainFault; readonly detail: string; readonly acceptedTo: number };
/** The escapement's own reader, passed in by the caller (so this file imports nothing). */
export type EscapementReader = (w: unknown) => { readonly ok: boolean; readonly stop?: string; readonly teeth?: number | null };

// ---------------------------------------------------------------- own canonical JSON + SHA-256
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") {
    const e = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(e.map(([k, x]) => [k, sortKeys(x)]));
  }
  return v;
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
/** "sha256:" + hex of the canonical JSON (keys sorted, as bim-kernel's canonicalJson). */
export const goingSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

// ---------------------------------------------------------------- own exact rationals
type Q = { n: bigint; d: bigint };
const ab = (x: bigint) => (x < 0n ? -x : x);
function gcd(a: bigint, b: bigint): bigint { a = ab(a); b = ab(b); while (b) { const t = a % b; a = b; b = t; } return a; }
function Qn(n: bigint, d: bigint = 1n): Q {
  if (d === 0n) throw new Error("÷0");
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const N = (x: number) => Qn(BigInt(x));
const plus = (a: Q, b: Q) => Qn(a.n * b.d + b.n * a.d, a.d * b.d);
const minus = (a: Q, b: Q) => Qn(a.n * b.d - b.n * a.d, a.d * b.d);
const times = (a: Q, b: Q) => Qn(a.n * b.n, a.d * b.d);
const over = (a: Q, b: Q) => Qn(a.n * b.d, a.d * b.n);
const cmp = (a: Q, b: Q) => Math.sign(Number(a.n * b.d - b.n * a.d));
const lo2 = (a: Q, b: Q) => (cmp(a, b) <= 0 ? a : b);
const hi2 = (a: Q, b: Q) => (cmp(a, b) >= 0 ? a : b);
const mag = (a: Q) => Qn(ab(a.n), a.d);
const str = (a: Q) => (a.d === 1n ? `${a.n}` : `${a.n}/${a.d}`);
function dyadic(x: number): Q {
  let e = 0n, m = x;
  while (!Number.isInteger(m)) { m *= 2; e++; }
  return Qn(BigInt(m), 1n << e);
}
function gridFloor(x: Q): number {
  const s = x.n * (1n << 30n), f = s >= 0n ? s / x.d : -((-s + x.d - 1n) / x.d);
  return Number(f) / 2 ** 30;
}
const PIlo = Qn(314159265358979n, 10n ** 14n), PIhi = Qn(314159265358980n, 10n ** 14n), TAN = Qn(91n, 250n), Z = N(0), ONE = N(1);

// ---------------------------------------------------------------- the fixture
type Mesh = { id: string; driver: number; driven: number; moduleMicro: number; centreDistanceMicro: number; depthLossMicro: number; backlashMicro: [number, number] };
type Esc = { teeth: number; tipRadius: number; span: number; palletWidth: number; lift: number; lockDepth: number; armLength: number; recoil: number; arc: number; torque: number | [number, number]; wear?: { entry?: number; exit?: number }; resolution: number; maxSpeed: number };
type Fx = { escapement: Esc; periodMicros: number | [number, number]; train: Mesh[]; motionWork: Mesh[]; horizonHours: number; toleranceSeconds: number; playLimitArcmin: number };
const int = (x: unknown, lo: number, hi: number): x is number => typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi;
function escBad(f: Esc): boolean {
  const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  if (!f || typeof f !== "object" || !(typeof f.torque === "number" || (Array.isArray(f.torque) && f.torque.length === 2))) return true;
  const t = typeof f.torque === "number" ? [f.torque, f.torque] : f.torque;
  if (!int(f.teeth, 6, 240)) return true;
  if (![f.tipRadius, f.span, f.palletWidth, f.lift, f.lockDepth, f.armLength, f.recoil, f.arc, f.resolution, f.maxSpeed, t[0], t[1]].every(fin)) return true;
  if (!(f.tipRadius > 0 && f.lift > 0 && f.armLength > 0 && f.arc > 0 && f.arc < 30 && f.maxSpeed > 0)) return true;
  if (!(f.resolution > 0 && f.resolution <= f.arc && (2 * f.arc) / f.resolution <= 20000)) return true;
  if (!(f.palletWidth > 0 && f.palletWidth < 360 / f.teeth / 2)) return true;
  if (!(f.span > 0 && f.span * (360 / f.teeth) + f.palletWidth < 180)) return true;
  if (!(f.recoil >= 0 && f.recoil < 45) || !(t[0]! <= t[1]!)) return true;
  for (const w of [f.wear?.entry, f.wear?.exit]) if (w !== undefined && !(fin(w) && w >= 0)) return true;
  return f.lockDepth - Math.min(f.wear?.entry ?? 0, f.wear?.exit ?? 0) + f.armLength >= f.tipRadius;
}
function meshBad(m: Mesh): boolean {
  return !m || typeof m !== "object" || typeof m.id !== "string" || !int(m.driver, 4, 1000) || !int(m.driven, 4, 1000) || !int(m.moduleMicro, 20, 20000) || !int(m.centreDistanceMicro, 1, 1e7)
    || !int(m.depthLossMicro, 0, 1e5) || !Array.isArray(m.backlashMicro) || m.backlashMicro.length !== 2 || !int(m.backlashMicro[0], 0, 1e5) || !int(m.backlashMicro[1], m.backlashMicro[0], 1e5);
}
function fixtureBad(f: Fx): boolean {
  if (!f || typeof f !== "object" || escBad(f.escapement)) return true;
  const T = typeof f.periodMicros === "number" ? [f.periodMicros, f.periodMicros] : Array.isArray(f.periodMicros) && f.periodMicros.length === 2 ? f.periodMicros : null;
  if (!T || !int(T[0], 1000, 1e9) || !int(T[1], T[0] as number, 1e9)) return true;
  if (!Array.isArray(f.train) || f.train.length < 1 || f.train.length > 6 || !Array.isArray(f.motionWork) || f.motionWork.length !== 2) return true;
  const all = [...f.train, ...f.motionWork];
  if (all.some(meshBad) || new Set(all.map((m) => m.id)).size !== all.length) return true;
  if (f.motionWork[0]!.centreDistanceMicro !== f.motionWork[1]!.centreDistanceMicro) return true;
  return !int(f.horizonHours, 1, 8760) || !int(f.toleranceSeconds, 0, 86400) || !int(f.playLimitArcmin, 1, 21600);
}

/** Re-check a going-train witness, imports none. Pass escapement-witness.ts's reader to re-derive the escapement too. */
export function checkGoingTrainWitness(input: unknown, readEscapement?: EscapementReader): GoingTrainCheck {
  const no = (fault: GoingTrainFault, detail: string): GoingTrainCheck => ({ ok: false, fault, detail, acceptedTo: 0 });
  const w = input as { schema: string; fixture: Fx; escapement: any; claims: any; assumes: unknown[]; digest: string };
  if (!w || typeof w !== "object" || w.schema !== "mutiny.going-train/1" || !w.claims || typeof w.claims !== "object" || !w.escapement || typeof w.escapement !== "object" || !Array.isArray(w.assumes) || typeof w.digest !== "string")
    return no("schema", "not a mutiny.going-train/1 witness");
  const { digest, ...body } = w;
  if (goingSha(body) !== digest) return no("digest", "the digest does not match the witness");
  const f = w.fixture, cl = w.claims, e = w.escapement;
  // 1. The escapement.
  const { digest: eDigest, ...eBody } = e;
  if (e.schema !== "mutiny.escapement/1" || goingSha(eBody) !== eDigest) return no("escapement", "the embedded escapement witness is not sealed by its own digest");
  if (!same(e.fixture, f?.escapement)) return no("escapement", "the escapement witness is not for the train's escapement");
  const eStop = e.claims?.stop, eCount = e.claims?.count;
  if (typeof eStop !== "string" || !eCount || !(eCount.teeth === null || Number.isInteger(eCount.teeth))) return no("escapement", "the escapement's claims are malformed");
  let mode: "re-read" | "digest-only" = "digest-only";
  if (readEscapement) {
    const r = readEscapement(e);
    if (!r.ok) return no("escapement", "the escapement's own reader refuses its witness");
    if ((r.stop !== undefined && r.stop !== eStop) || (r.teeth !== undefined && r.teeth !== eCount.teeth)) return no("escapement", "the escapement's reader finds another stop or count");
    mode = "re-read";
  }
  if (!same(cl.escapement, { digest: eDigest, stop: eStop, teeth: eCount.teeth })) return no("escapement", "the claims misstate the escapement's digest, stop or count");
  // The fixture.
  if (fixtureBad(f)) {
    if (cl.stop !== "fixture-invalid") return no("fixture", "the fixture is not one the solver accepts, and the witness does not say so");
    const zero = ["0", "0"];
    const exp = { verdict: "not_proven", stop: "fixture-invalid", requested: [0, int(f?.horizonHours, 1, 8760) ? f.horizonHours : 0], verified: [0, 0], verifiedExact: "0", escapement: cl.escapement, trainRatio: "0", motionRatio: "0",
      escapeTurnsPerHour: null, minuteTurnsPerHour: null, hourTurnsPerHour: null, driftPerDay: null, exceeds: null, meshes: [], play: { minute: zero, hour: zero }, rows: [] };
    if (!same(cl, exp)) return no("claims", "a fixture-invalid witness states more than the refusal");
    return { ok: true, stop: "fixture-invalid", verdict: "not_proven", verified: [0, 0], status: [], escapement: mode };
  }
  if (cl.stop === "fixture-invalid") return no("fixture", "the fixture is valid, yet the witness says it is not");
  // 2. Ratios.
  const ratio = (ms: Mesh[]) => ms.reduce((r, m) => times(r, Qn(BigInt(m.driven), BigInt(m.driver))), ONE);
  const G = ratio(f.train), R = ratio(f.motionWork);
  if (cl.trainRatio !== str(over(ONE, G)) || cl.motionRatio !== str(R)) return no("ratio", `the stated ratios are not the tooth counts' (${str(over(ONE, G))}, ${str(R)})`);
  // 3. Rates.
  const counted = eStop === "certified" && eCount.teeth !== null && !eCount.atLeast, c = BigInt(counted ? eCount.teeth : 0), Ne = BigInt(f.escapement.teeth);
  const T = (typeof f.periodMicros === "number" ? [f.periodMicros, f.periodMicros] : f.periodMicros).map((x) => BigInt(x));
  const escR = [Qn(3600000000n * c, T[1]! * Ne), Qn(3600000000n * c, T[0]! * Ne)], hm = escR.map((x) => times(x, G)), hh = hm.map((x) => over(x, R));
  const pr = (a: Q[]) => [str(a[0]!), str(a[1]!)];
  if (!same(cl.escapeTurnsPerHour, counted ? pr(escR) : null) || !same(cl.minuteTurnsPerHour, counted ? pr(hm) : null) || !same(cl.hourTurnsPerHour, counted ? pr(hh) : null))
    return no("ratio", "the stated turns an hour are not the checker's");
  // 4. Drift and the horizon.
  const rM = hm.map((x) => minus(x, ONE)), rH = hh.map((x) => minus(times(N(12), x), ONE)), day = N(86400);
  const drift = { minute: pr(rM.map((x) => times(x, day))), hour: pr(rH.map((x) => times(x, day))) };
  if (!same(cl.driftPerDay, counted ? drift : null)) return no("drift", "the stated drift per day is not the checker's");
  const H = N(f.horizonHours), E = N(f.toleranceSeconds);
  const hand = (r: Q[]) => {
    const big = hi2(mag(r[0]!), mag(r[1]!)), small = cmp(r[0]!, Z) <= 0 && cmp(r[1]!, Z) >= 0 ? Z : lo2(mag(r[0]!), mag(r[1]!));
    const t1 = big.n === 0n ? null : over(E, times(big, N(3600))), t2 = small.n === 0n ? null : over(E, times(small, N(3600)));
    return { t1, t2, s: t1 === null || cmp(t1, H) >= 0 ? "met" : t2 !== null && cmp(t2, H) < 0 ? "short" : "not_proven" };
  };
  const hM = hand(rM), hH = hand(rH);
  // 5. Meshes and play.
  const meshes: unknown[] = [];
  const num = (m: Mesh) => {
    const std = Qn(BigInt(m.moduleMicro * (m.driver + m.driven)), 2n), loss = minus(N(m.centreDistanceMicro), std);
    const j = [N(m.backlashMicro[0]), plus(N(m.backlashMicro[1]), cmp(loss, Z) > 0 ? times(times(N(2), loss), TAN) : Z)], r = Qn(BigInt(m.moduleMicro * m.driven), 2n);
    return { std, loss, j, rad: [over(j[0]!, r), over(j[1]!, r)] };
  };
  const arc = (rad: Q[]) => [over(times(rad[0]!, N(10800)), PIhi), over(times(rad[1]!, N(10800)), PIlo)];
  let sp = ONE, pm = [Z, Z];
  for (const m of f.train) {
    const x = num(m); sp = times(sp, Qn(BigInt(m.driver), BigInt(m.driven)));
    const p = arc([over(x.rad[0]!, sp), over(x.rad[1]!, sp)]); pm = [plus(pm[0]!, p[0]!), plus(pm[1]!, p[1]!)];
    meshes.push({ id: m.id, on: "train", standard: str(x.std), depthLoss: str(x.loss), backlash: pr(x.j), play: pr(p) });
  }
  let ph = [over(pm[0]!, R), over(pm[1]!, R)], ms = ONE;
  for (const m of f.motionWork) {
    const x = num(m); ms = times(ms, Qn(BigInt(m.driver), BigInt(m.driven)));
    const k = over(over(ONE, R), ms), p = arc([times(x.rad[0]!, k), times(x.rad[1]!, k)]); ph = [plus(ph[0]!, p[0]!), plus(ph[1]!, p[1]!)];
    meshes.push({ id: m.id, on: "motion", standard: str(x.std), depthLoss: str(x.loss), backlash: pr(x.j), play: pr(p) });
  }
  if (!same(cl.meshes, meshes)) return no("mesh", "a stated mesh (standard distance, depth loss or backlash) is not the checker's");
  if (!same(cl.play, { minute: pr(pm), hour: pr(ph) })) return no("play", "the stated hand play is not the checker's");
  // The stop.
  const all = [...f.train, ...f.motionWork].map((m) => ({ m, loss: num(m).loss }));
  const jam = all.some((x) => cmp(x.loss, Z) < 0), shallow = all.some((x) => cmp(x.loss, N(x.m.depthLossMicro)) > 0);
  const fast = cmp(over(times(times(N(2), PIhi), dyadic(f.escapement.arc)), Qn(T[0]!, 1000000n)), dyadic(f.escapement.maxSpeed)) > 0;
  const stop = eStop !== "certified" ? (e.claims.verdict === "blocked" ? "escapement-blocked" : "escapement-not-proven") : !counted ? "escapement-not-proven" : fast ? "pendulum-too-fast"
    : jam ? "mesh-jam" : shallow ? "mesh-shallow" : hM.s === "short" || hH.s === "short" ? "drift-exceeds" : hM.s === "not_proven" || hH.s === "not_proven" ? "drift-unresolved" : "certified";
  const timed = stop === "certified" || stop === "drift-exceeds" || stop === "drift-unresolved";
  const outHand = !timed ? undefined : hM.s === "short" ? "minute" : hH.s === "short" ? "hour" : undefined;
  if (cl.stop !== stop) return no("stop", `stated ${cl.stop}, the checker finds ${stop}`);
  if (!same(cl.exceeds, outHand ? { hand: outHand, at: str((outHand === "minute" ? hM : hH).t2!) } : null)) return no("stop", "the stated out-of-tolerance witness is not the checker's");
  // The range.
  let v = Z;
  if (timed) { v = H; for (const h of [hM, hH]) if (h.t1 !== null) v = lo2(v, h.t1); }
  if (!same(cl.requested, [0, f.horizonHours]) || !same(cl.verified, [0, gridFloor(v)]) || cl.verifiedExact !== str(v)) return no("range", `the requested or verified range is not [0, ${f.horizonHours}] / [0, ${str(v)}] h`);
  // 6. Rows and verdict.
  const losses = all.map((x) => x.loss), limit = N(f.playLimitArcmin);
  const lossLo = losses.reduce(lo2), lossHi = losses.reduce(hi2);
  const s3 = (p: Q[]) => (cmp(p[1]!, limit) <= 0 ? "met" : cmp(p[0]!, limit) > 0 ? "short" : "not_proven");
  const rows = [
    { id: "minute-hand-one-turn-per-hour", requirement: `The minute hand makes exactly 1 turn an hour: within ±${f.toleranceSeconds} s of true time over ${f.horizonHours} h`, unit: "turns/h", required: "1", achieved: counted ? pr(hm) : [null, null], status: timed ? hM.s : "not_proven" },
    { id: "hour-hand-twelfth-turn-per-hour", requirement: `The hour hand makes exactly 1/12 turn an hour (motion work 12:1): within ±${f.toleranceSeconds} s over ${f.horizonHours} h`, unit: "turns/h", required: "1/12", achieved: counted ? pr(hh) : [null, null], status: timed ? hH.s : "not_proven" },
    { id: "meshes-centre-distance", requirement: "Every mesh runs at a centre distance at or over standard (m(Z + z)/2), by no more than its declared depth loss", unit: "µm", required: "0", achieved: [str(lossLo), str(lossHi)], status: jam || shallow ? "short" : "met" },
    { id: "minute-hand-play", requirement: `The minute hand's play from the going train's backlash is at most ${f.playLimitArcmin}′`, unit: "arcmin", required: str(limit), achieved: pr(pm), status: s3(pm) },
    { id: "hour-hand-play", requirement: `The hour hand's play (going train and motion work) is at most ${f.playLimitArcmin}′`, unit: "arcmin", required: str(limit), achieved: pr(ph), status: s3(ph) },
  ];
  if (!same(cl.rows, rows)) return no("rows", "the stated rows are not the checker's");
  const verdict = stop === "certified" ? "clear" : stop === "mesh-jam" || stop === "escapement-blocked" ? "blocked" : "not_proven";
  if (cl.verdict !== verdict) return no("verdict", `stated ${cl.verdict}, the checker finds ${verdict}`);
  const keys = ["verdict", "stop", "requested", "verified", "verifiedExact", "escapement", "trainRatio", "motionRatio", "escapeTurnsPerHour", "minuteTurnsPerHour", "hourTurnsPerHour", "driftPerDay", "exceeds", "meshes", "play", "rows"];
  if (!same(Object.keys(cl).sort(), keys.sort())) return no("claims", "the claims carry fields the checker does not derive");
  return { ok: true, stop, verdict, verified: [0, gridFloor(v)], status: rows.map((r) => r.status), escapement: mode };
}

// ================================================================ winding (schema mutiny.winding/1)
/**
 * Independent checker for a winding (going.ts's checkWinding). Its own interval arithmetic (each result rounded to
 * nearest, then stepped one float outward). From the declared fixture alone it rebuilds the cell edges (the resolution's
 * grid and every ratchet tip) and, cell by cell, carrying the tooth and the click's state (ride, fall, land) itself:
 *  1. the ramp's depth h(1 − φ/p) and the drive at the great wheel (the residual, plus a Harrison spring's
 *     Tgoing − k·ω_gw·t never below 0): the stored bands must contain its own;
 *  2. off each tip, the click's fall [a₀, a₁]τ²/2 and the ramp at the cell's end: stored must contain its own; the
 *     phase from the stored numbers (fall while the fall's top is above the ramp's bottom; landed once the fall's
 *     bottom is below the ramp's top), and each landing's depth the hull of its land cells' depths;
 *  3. the stop cell's reason, re-derived from its own numbers; the landings, the back-run, the rows, the verdict.
 */
export type WindingFault = "schema" | "digest" | "fixture" | "tiling" | "enclosure" | "phase" | "landing" | "drive" | "stop" | "range" | "rows" | "verdict" | "claims";
export type WindingCheck =
  | { readonly ok: true; readonly cells: number; readonly verified: readonly [number, number]; readonly stop: string; readonly verdict: string; readonly status: readonly string[] }
  | { readonly ok: false; readonly fault: WindingFault; readonly detail: string; readonly acceptedTo: number };

type Iv = readonly [number, number];
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const ivl = (lo: number, hi: number): Iv => [nextDown(lo), nextUp(hi)];
const P = (x: number): Iv => [x, x];
const iAdd = (a: Iv, b: Iv) => ivl(a[0] + b[0], a[1] + b[1]);
const iSub = (a: Iv, b: Iv) => ivl(a[0] - b[1], a[1] - b[0]);
function iMul(a: Iv, b: Iv): Iv {
  const p = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  return ivl(Math.min(...p), Math.max(...p));
}
function iDiv(a: Iv, b: Iv): Iv {
  if (!(b[0] > 0 || b[1] < 0)) return [-Infinity, Infinity];
  const p = [a[0] / b[0], a[0] / b[1], a[1] / b[0], a[1] / b[1]];
  return ivl(Math.min(...p), Math.max(...p));
}
const iSqr = (a: Iv): Iv => (a[0] >= 0 ? ivl(a[0] * a[0], a[1] * a[1]) : a[1] <= 0 ? ivl(a[1] * a[1], a[0] * a[0]) : ivl(0, Math.max(a[0] * a[0], a[1] * a[1])));
const within = (outer: Iv, inner: Iv) => outer[0] <= inner[0] && inner[1] <= outer[1];
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && typeof x[0] === "number" && typeof x[1] === "number" && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] <= x[1];

type WBand = number | [number, number];
type WFx = { ratchetTeeth: number; toothDepth: number; engagement: number; clickMass: number; clickArm: number; spring: { preload: WBand; rate: number }; windingSpeed: number; windAngle: number;
  resolution: number; drive: { going: WBand; whileWinding: WBand }; maintaining: null | { kind: string; rate: number }; greatWheelDegPerHour: number };
type WLanding = { tooth: number; from: number; to: number; depth: Iv };
type WCell = { a: Iv; tooth: number; phase: string; depth: Iv; fallEnd?: Iv; rampEnd?: Iv; drive: Iv; landing?: WLanding };
const bnd = (x: WBand): Iv => (typeof x === "number" ? [x, x] : [x[0], x[1]]);
function windBad(f: WFx): boolean {
  const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  const ok = (x: unknown) => fin(x) || (Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1]);
  if (!f || typeof f !== "object" || !f.spring || !f.drive) return true;
  if (!int(f.ratchetTeeth, 6, 120)) return true;
  if (![f.toothDepth, f.engagement, f.clickMass, f.clickArm, f.spring.rate, f.windingSpeed, f.windAngle, f.resolution, f.greatWheelDegPerHour].every(fin)) return true;
  if (!ok(f.spring.preload) || !ok(f.drive.going) || !ok(f.drive.whileWinding)) return true;
  if (!(f.toothDepth > 0 && f.engagement > 0 && f.engagement < f.toothDepth && f.clickMass > 0 && f.clickArm > f.toothDepth && f.spring.rate >= 0)) return true;
  if (!(f.windingSpeed > 0 && f.greatWheelDegPerHour >= 0)) return true;
  const p = 360 / f.ratchetTeeth;
  if (!(f.windAngle >= 2 * p && f.windAngle <= 3600) || !(f.resolution > 0 && f.resolution <= p && f.windAngle / f.resolution <= 50000)) return true;
  return f.maintaining !== null && !(f.maintaining && f.maintaining.kind === "harrison" && fin(f.maintaining.rate) && f.maintaining.rate > 0);
}
function windEdges(f: WFx): number[] {
  const e: number[] = [];
  for (let k = 0; k * f.resolution < f.windAngle; k++) e.push(k * f.resolution);
  for (let j = 1; (j * 360) / f.ratchetTeeth < f.windAngle; j++) e.push((j * 360) / f.ratchetTeeth);
  e.push(f.windAngle);
  e.sort((x, y) => x - y);
  return e.filter((x, k) => k === 0 || x > e[k - 1]!);
}
function wCellShape(c: unknown): c is WCell {
  const x = c as WCell;
  if (!x || typeof x !== "object" || !isIv(x.a) || !Number.isInteger(x.tooth) || typeof x.phase !== "string" || !isIv(x.depth) || !isIv(x.drive)) return false;
  if ((x.fallEnd !== undefined && !isIv(x.fallEnd)) || (x.rampEnd !== undefined && !isIv(x.rampEnd))) return false;
  return x.landing === undefined || (!!x.landing && Number.isInteger(x.landing.tooth) && typeof x.landing.from === "number" && typeof x.landing.to === "number" && isIv(x.landing.depth));
}

/** Re-check a winding witness, imports none. */
export function checkWindingWitness(input: unknown): WindingCheck {
  let acceptedTo = 0;
  const no = (fault: WindingFault, detail: string): WindingCheck => ({ ok: false, fault, detail, acceptedTo });
  const w = input as { schema: string; fixture: WFx; cells: unknown[]; claims: any; assumes: unknown[]; digest: string };
  if (!w || typeof w !== "object" || w.schema !== "mutiny.winding/1" || !Array.isArray(w.cells) || !w.claims || typeof w.claims !== "object" || !Array.isArray(w.assumes) || typeof w.digest !== "string")
    return no("schema", "not a mutiny.winding/1 witness");
  const { digest, ...body } = w;
  if (goingSha(body) !== digest) return no("digest", "the digest does not match the witness");
  if (!w.cells.every(wCellShape)) return no("schema", "a cell is malformed");
  const f = w.fixture, cl = w.claims, cells = w.cells as WCell[];
  const requested = [0, Number.isFinite(f?.windAngle) ? f.windAngle : 0];
  if (windBad(f)) {
    const exp = { verdict: "not_proven", stop: "fixture-invalid", requested, verified: [0, 0], stopCell: null, landings: [], backRunTeeth: null, rows: [] };
    if (cl.stop !== "fixture-invalid") return no("fixture", "the fixture is not one the solver accepts, and the witness does not say so");
    if (cells.length || !same(cl, exp)) return no("claims", "a fixture-invalid witness states more than the refusal");
    return { ok: true, cells: 0, verified: [0, 0], stop: "fixture-invalid", verdict: "not_proven", status: [] };
  }
  if (cl.stop === "fixture-invalid") return no("fixture", "the fixture is valid, yet the witness says it is not");
  const edges = windEdges(f), h = f.toothDepth, p = iDiv(P(360), P(f.ratchetTeeth)), om = P(f.windingSpeed), tipAt = (j: number) => (j * 360) / f.ratchetTeeth;
  const F = bnd(f.spring.preload), half = iMul(iDiv(iMul([F[0], F[1] + f.spring.rate * h], P(1e6)), P(f.clickMass)), P(0.5));
  const Tww = bnd(f.drive.whileWinding), Tgo = bnd(f.drive.going), mp = f.maintaining, gw = iDiv(P(f.greatWheelDegPerHour), P(3600));
  if (cells.length > edges.length - 1) return no("tiling", "more cells than the winding has");
  // Own numbers for cell k with the carried state; the decision reads the stored cell.
  let tooth = 0, state = "ride", landFrom = 0, band: Iv | null = null;
  const landings: WLanding[] = [], drives: Iv[] = [];
  type Own = { a: Iv; tooth: number; skipped: boolean; atTip: boolean; depth: Iv; drive: Iv; fallEnd: Iv; rampEnd: Iv };
  const own = (k: number): Own => {
    const a: Iv = [edges[k]!, edges[k + 1]!], atTip = a[0] === tipAt(tooth + 1), t = atTip ? tooth + 1 : tooth, tip = tipAt(t);
    const depth = iSub(P(h), iMul(P(h), iDiv(iSub(a, P(tip)), p)));
    let aux: Iv = [0, 0];
    if (mp) { const x = iSub(Tgo, iMul(iMul(P(mp.rate), gw), iDiv(a, om))); aux = [Math.max(0, x[0]), Math.max(0, x[1])]; }
    const phi1 = iSub(P(a[1]), P(tip));
    return { a, tooth: t, skipped: atTip && state !== "ride", atTip, depth, drive: iAdd(Tww, aux), fallEnd: iMul(half, iSqr(iDiv(phi1, om))), rampEnd: iSub(P(h), iMul(P(h), iDiv(phi1, p))) };
  };
  /** The cell's outcome from the stored numbers: "go" (a verified cell), or the stop it must be. */
  const decide = (c: WCell, o: Own, k: number): { kind: "go"; phase: string; landing?: WLanding } | { kind: "stop"; stop: string; phase: string; landing?: WLanding } | { kind: "bad"; fault: WindingFault; detail: string } => {
    if (c.a[0] !== o.a[0] || c.a[1] !== o.a[1]) return { kind: "bad", fault: "tiling", detail: `cell ${k} is not the winding's cell [${o.a[0]}, ${o.a[1]}]` };
    if (c.tooth !== o.tooth) return { kind: "bad", fault: "phase", detail: `cell ${k}: the tooth is not the one carried` };
    if (!within(c.depth, o.depth)) return { kind: "bad", fault: "enclosure", detail: `cell ${k}: the stated ramp depth does not contain the checker's` };
    if (k === 0 && !(F[0] > 0)) return { kind: "stop", stop: "click-lift-off", phase: "ride" };
    if (!within(c.drive, o.drive)) return { kind: "bad", fault: "drive", detail: `cell ${k}: the stated drive does not contain the checker's` };
    if (o.skipped) return { kind: "stop", stop: "click-unresolved", phase: "fall" };
    const st = o.atTip ? "fall" : state;
    if (c.drive[1] <= 0) return { kind: "stop", stop: "train-reverses", phase: st };
    if (!(c.drive[0] > 0)) return { kind: "stop", stop: "drive-unresolved", phase: st };
    if (st === "ride") return { kind: "go", phase: "ride" };
    if (!c.fallEnd || !c.rampEnd || !within(c.fallEnd, o.fallEnd) || !within(c.rampEnd, o.rampEnd)) return { kind: "bad", fault: "enclosure", detail: `cell ${k}: the stated fall or ramp end does not contain the checker's` };
    if (st === "fall" && c.fallEnd[1] < c.rampEnd[0]) return { kind: "go", phase: "fall" };
    const from = st === "fall" ? c.a[0] : landFrom, b: Iv = st === "fall" || !band ? c.depth : [Math.min(band[0], c.depth[0]), Math.max(band[1], c.depth[1])];
    if (!(c.fallEnd[0] >= c.rampEnd[1])) return { kind: "go", phase: "land" };
    const landing = { tooth: o.tooth, from, to: c.a[1], depth: b };
    if (b[1] < f.engagement) return { kind: "stop", stop: "click-slips", phase: "land", landing };
    if (!(b[0] >= f.engagement)) return { kind: "stop", stop: "click-unresolved", phase: "land", landing };
    return { kind: "go", phase: "land", landing };
  };
  const advance = (c: WCell, o: Own, phase: string) => {
    if (o.atTip) { tooth = o.tooth; state = "fall"; }
    if (phase === "land") {
      if (state === "fall") { state = "land"; landFrom = c.a[0]; band = c.depth; } else band = [Math.min(band![0], c.depth[0]), Math.max(band![1], c.depth[1])];
    }
  };
  for (let k = 0; k < cells.length; k++) {
    const c = cells[k]!, o = own(k), d = decide(c, o, k);
    if (d.kind === "bad") return no(d.fault, d.detail);
    if (d.kind === "stop") return no("phase", `cell ${k}: the checker stops here (${d.stop}), the witness goes on`);
    if (c.phase !== d.phase) return no("phase", `cell ${k}: stated ${c.phase}, the checker finds ${d.phase}`);
    if (!same(c.landing, d.landing)) return no("landing", `cell ${k}: the stated landing is not the checker's`);
    if (d.phase === "ride" && (c.fallEnd !== undefined || c.rampEnd !== undefined)) return no("claims", `cell ${k}: a riding cell states a fall`);
    advance(c, o, d.phase);
    if (d.landing) { landings.push(d.landing); state = "ride"; }
    drives.push(c.drive);
    acceptedTo = c.a[1];
  }
  // The stop.
  const sc = cl.stopCell as WCell | null;
  let stop = "certified", stopLanding: WLanding | undefined;
  if (cells.length === edges.length - 1) {
    if (sc !== null) return no("stop", "every cell is verified, yet the witness states a stop cell");
  } else {
    if (!wCellShape(sc)) return no("stop", "the stop cell is missing or malformed");
    const o = own(cells.length), d = decide(sc, o, cells.length);
    if (d.kind === "bad") return no(d.fault === "tiling" ? "stop" : d.fault, `the stop cell: ${d.detail}`);
    if (d.kind === "go") return no("stop", "the checker finds the stop cell whole");
    if (sc.phase !== d.phase) return no("phase", `the stop cell: stated ${sc.phase}, the checker finds ${d.phase}`);
    if (!same(sc.landing, d.landing)) return no("landing", "the stop cell's landing is not the checker's");
    stop = d.stop; stopLanding = d.landing;
    if (stop !== "click-lift-off") drives.push(sc.drive);
    if (stop === "click-slips") landings.push(stopLanding!);
  }
  if (cl.stop !== stop) return no("stop", `stated ${cl.stop}, the checker finds ${stop}`);
  const verified = [0, cells.length ? cells.at(-1)!.a[1] : 0];
  if (!same(cl.requested, requested) || !same(cl.verified, verified)) return no("range", `the requested or verified range is not [0, ${requested[1]}] / [0, ${verified[1]}]`);
  if (!same(cl.landings, landings)) return no("landing", "the stated landings are not the cells'");
  const lo = landings.length ? Math.min(...landings.map((l) => l.depth[0])) : null, hi = landings.length ? Math.min(...landings.map((l) => l.depth[1])) : null;
  const dlo = drives.length ? Math.min(...drives.map((x) => x[0])) : null, dhi = drives.length ? Math.min(...drives.map((x) => x[1])) : null;
  const rows = [
    { id: "click-holds-each-tooth", requirement: `The click re-engages each tooth at least ${f.engagement} mm deep, so the arbor never runs back by more than one tooth`, unit: "mm", required: f.engagement, achieved: [lo, hi],
      status: stop === "click-slips" ? "short" : stop === "certified" && landings.length ? "met" : "not_proven" },
    { id: "train-never-reverses-while-winding", requirement: "The train keeps a positive drive torque throughout winding (the escape wheel never recoils)", unit: "N·mm", required: 0, achieved: [dlo, dhi],
      status: stop === "train-reverses" ? "short" : stop === "certified" ? "met" : "not_proven" },
  ];
  if (!same(cl.rows, rows)) return no("rows", "the stated rows are not the checker's");
  if (cl.backRunTeeth !== (rows[0]!.status === "met" ? 1 : null)) return no("rows", "the stated back-run is not the checker's");
  const verdict = stop === "certified" ? "clear" : "not_proven";
  if (cl.verdict !== verdict) return no("verdict", `stated ${cl.verdict}, the checker finds ${verdict}`);
  if (!same(Object.keys(cl).sort(), ["backRunTeeth", "landings", "requested", "rows", "stop", "stopCell", "verdict", "verified"])) return no("claims", "the claims carry fields the checker does not derive");
  return { ok: true, cells: cells.length, verified: [0, verified[1]!], stop, verdict, status: rows.map((r) => r.status) };
}
