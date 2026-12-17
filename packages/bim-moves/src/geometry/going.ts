// SPDX-License-Identifier: Apache-2.0
/**
 * A pendulum clock's going train and motion work (toy № 68, "The Going Train"), proven as exact rational arithmetic on
 * declared tooth counts. going-witness.ts re-derives every number without importing this file.
 *
 * The model:
 *  - The escapement (escapement.ts, row M358) is proven first, over one double swing: its certified count c (teeth per
 *    double swing, 1 when met) and the declared double-swing period T (µs, an integer or an integer interval) give the
 *    escape wheel 3600·10⁶·c/(T·Nₑ) turns an hour, Nₑ the escapement's tooth count.
 *  - The going train runs from the centre (minute) arbor out to the escape arbor, one mesh per arbor pair: a driver
 *    (wheel) of Z teeth on the arbor nearer the centre drives a driven (pinion) of z teeth on the next. The centre
 *    arbor turns G = Π z/Z times the escape arbor's turns: the minute hand makes Hm = 3600·10⁶·c·G/(T·Nₑ) turns an hour.
 *  - The motion work: the cannon pinion (on the centre arbor) drives the minute wheel; the minute pinion (on the
 *    minute wheel's stud) drives the hour wheel, which rides the cannon pinion: both meshes share one centre distance
 *    (declared, checked). Its ratio R = Π z/Z must be 12: the hour hand makes Hm/R turns an hour.
 *  - Each mesh declares its module m and centre distance a (integer µm): the standard distance is m·(Z + z)/2; the
 *    depth loss Δa = a − m(Z + z)/2 must lie in [0, the declared allowance] (Δa < 0: the teeth bottom, the train jams,
 *    Blocked). Its backlash is declared as a band [j₀, j₁] µm at the pitch circle; Δa opens it by at most 2Δa·tan 20°,
 *    taken as 2Δa·91/250 (> tan 20°: going-backlash-20). Each mesh's play, j over the driven pitch radius, is carried to
 *    its hand's arbor by the exact speed ratio and turned into minutes of arc with π enclosed between two rationals.
 *  - The hands must keep within ±E seconds of true time over the requested run (H hours): a hand's rate error r (Hm − 1,
 *    or R'·… for the hour hand: 12·Hm/R − 1) is an exact rational interval over the declared period; the hand is
 *    proven within E up to t₁ = E/max|r| and proven out past t₂ = E/min|r|. Requested [0, H] h; verified [0, min(H, t₁)].
 *
 * Every number in the witness is an exact rational (a string "p/q"), from integers and the escapement's certified
 * count; the digest hashes the declared fixture, the escapement witness (its own digest inside) and these rationals.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { camReengages, type PlanarChain } from "./chain";
import { checkEscapement, escapementFixtureProblem, ESCAPEMENT_BASE, type EscapementFixture, type EscapementWitness } from "./escapement";
import { add, mul, pt, recip, sqr, sub, type I } from "./interval";
import type { Assumption, MoveVerdict, RequirementStatus } from "./moves-answer";

export const GOING_TRAIN_SCHEMA = "mutiny.going-train/1";

/** One mesh: the driver's Z teeth drive the driven's z; all lengths integer µm. */
export interface GearMesh {
  readonly id: string;
  readonly driver: number;
  readonly driven: number;
  readonly moduleMicro: number;
  readonly centreDistanceMicro: number;
  /** The largest depth loss Δa (centre distance over standard) the mesh is declared to run at. */
  readonly depthLossMicro: number;
  /** The backlash at the pitch circle at the standard centre distance, a band [lo, hi]. */
  readonly backlashMicro: readonly [number, number];
}
export interface GoingTrainFixture {
  readonly escapement: EscapementFixture;
  /** The pendulum's double-swing period, µs: an integer or an integer interval [lo, hi]. */
  readonly periodMicros: number | readonly [number, number];
  /** Centre arbor → … → escape arbor. */
  readonly train: readonly GearMesh[];
  /** Cannon pinion → minute wheel, minute pinion → hour wheel. */
  readonly motionWork: readonly [GearMesh, GearMesh];
  /** The requested run, whole hours. */
  readonly horizonHours: number;
  /** Each hand within ±this many seconds of true time over the run. */
  readonly toleranceSeconds: number;
  /** Each hand's play, at most this many minutes of arc. */
  readonly playLimitArcmin: number;
}

/** An exact rational, "p/q" (q > 0, reduced; "p" when q = 1). */
export type Rat = string;
export type GoingStop = "certified" | "drift-exceeds" | "drift-unresolved" | "mesh-jam" | "mesh-shallow" | "pendulum-too-fast" | "escapement-blocked" | "escapement-not-proven" | "fixture-invalid";
export type GoingHand = "minute" | "hour";
export interface GoingRow {
  readonly id: "minute-hand-one-turn-per-hour" | "hour-hand-twelfth-turn-per-hour" | "meshes-centre-distance" | "minute-hand-play" | "hour-hand-play";
  readonly requirement: string;
  readonly unit: string;
  readonly required: Rat;
  /** null: not known (unbounded that way). */
  readonly achieved: readonly [Rat | null, Rat | null];
  readonly status: RequirementStatus;
}
export interface GoingMesh {
  readonly id: string;
  readonly on: "train" | "motion";
  /** m(Z + z)/2, µm. */
  readonly standard: Rat;
  /** Δa = a − standard, µm. */
  readonly depthLoss: Rat;
  /** The backlash band with the depth loss's opening, µm. */
  readonly backlash: readonly [Rat, Rat];
  /** The driven arbor's play carried to its hand (minute hand for the train, hour hand for the motion work), arcmin. */
  readonly play: readonly [Rat, Rat];
}
export interface GoingClaims {
  readonly verdict: MoveVerdict;
  readonly stop: GoingStop;
  /** Hours of running: requested [0, H]; verified [0, v], v floored onto the 2^-30 grid (verifiedExact the rational). */
  readonly requested: readonly [number, number];
  readonly verified: readonly [number, number];
  readonly verifiedExact: Rat;
  /** The escapement's proof as the train reads it: its digest, stop, and certified count per double swing. */
  readonly escapement: { readonly digest: string; readonly stop: string; readonly teeth: number | null };
  /** Escape-arbor turns per centre-arbor turn (Π Z/z, 60 for a seconds clock), and centre turns per hour-wheel turn (the motion work, 12). */
  readonly trainRatio: Rat;
  readonly motionRatio: Rat;
  /** Turns an hour over the declared period (null without a certified count). */
  readonly escapeTurnsPerHour: readonly [Rat, Rat] | null;
  readonly minuteTurnsPerHour: readonly [Rat, Rat] | null;
  readonly hourTurnsPerHour: readonly [Rat, Rat] | null;
  /** Each hand's gain (+) or loss (−), seconds a day. */
  readonly driftPerDay: { readonly minute: readonly [Rat, Rat]; readonly hour: readonly [Rat, Rat] } | null;
  /** The first hand proven out of tolerance within the run, and the hour from which it is (the witness). */
  readonly exceeds: { readonly hand: GoingHand; readonly at: Rat } | null;
  readonly meshes: readonly GoingMesh[];
  readonly play: { readonly minute: readonly [Rat, Rat]; readonly hour: readonly [Rat, Rat] };
  readonly rows: readonly GoingRow[];
}
export interface GoingTrainWitness {
  readonly schema: typeof GOING_TRAIN_SCHEMA;
  readonly fixture: GoingTrainFixture;
  /** The escapement's own witness (escapement-witness.ts re-reads it). */
  readonly escapement: EscapementWitness;
  readonly claims: GoingClaims;
  readonly assumes: readonly Assumption[];
  readonly digest: string;
}
export interface GoingTrainAnswer extends GoingClaims {
  readonly kind: "going-train";
  readonly assumes: readonly Assumption[];
  readonly witness: GoingTrainWitness;
}

export const GOING_TRAIN_ASSUMES: readonly Assumption[] = [
  { id: "going-escapement-count", statement: "The escape wheel advances the escapement's certified count of teeth per double swing, every double swing (the proven swing repeats)." },
  { id: "going-period", statement: "The pendulum's double-swing period lies in the declared interval throughout the run; the pendulum's peak speed is 2π·A/T (simple harmonic), checked against the escapement's declared speed." },
  { id: "going-backlash-20", statement: "Involute-equivalent flanks at a pressure angle of at most 20°: a centre distance Δa over standard opens the backlash by at most 2Δa·tan 20°, bounded by 2Δa·91/250; play is the backlash over the driven pitch radius, all meshes slack the same way (worst case)." },
  { id: "going-rigid", statement: "Arbors, wheels and hands are rigid and run true; the hands are fast on their arbors (the cannon pinion's friction never slips while running)." },
];

const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
export const goingTrainDigest = (w: Omit<GoingTrainWitness, "digest">) => sha(w);

// ---------------------------------------------------------------- exact rationals (BigInt)
interface Q { readonly n: bigint; readonly d: bigint }
const babs = (x: bigint) => (x < 0n ? -x : x);
const gcd = (a: bigint, b: bigint): bigint => { a = babs(a); b = babs(b); while (b) [a, b] = [b, a % b]; return a; };
function q(n: bigint, d: bigint = 1n): Q {
  if (d === 0n) throw new Error("rational over 0");
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}
const qi = (x: number) => q(BigInt(x));
const qadd = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
const qsub = (a: Q, b: Q) => q(a.n * b.d - b.n * a.d, a.d * b.d);
const qmul = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
const qdiv = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
const qcmp = (a: Q, b: Q) => { const x = a.n * b.d - b.n * a.d; return x < 0n ? -1 : x > 0n ? 1 : 0; };
const qmin = (a: Q, b: Q) => (qcmp(a, b) <= 0 ? a : b);
const qmax = (a: Q, b: Q) => (qcmp(a, b) >= 0 ? a : b);
const qabs = (a: Q) => q(babs(a.n), a.d);
const ZQ = q(0n), ONEQ = q(1n);
/** The exact rational of a finite double (its dyadic value). */
function qOfDouble(x: number): Q {
  if (Number.isInteger(x)) return q(BigInt(x));
  let e = 0n, m = x;
  while (!Number.isInteger(m)) { m *= 2; e++; }
  return q(BigInt(m), 1n << e);
}
const rs = (a: Q): Rat => (a.d === 1n ? `${a.n}` : `${a.n}/${a.d}`);
/** A rational's float value (for drawing and the floored grid only). */
export function ratNumber(r: Rat): number {
  const [n, d] = r.split("/");
  return d === undefined ? Number(n) : Number(BigInt(n!) * 10n ** 18n / BigInt(d)) / 1e18;
}
/** The largest point of the 2^-30 grid at or below x. */
function floorGrid(x: Q): number {
  const s = x.n * (1n << 30n), f = s >= 0n ? s / x.d : -((-s + x.d - 1n) / x.d);
  return Number(f) / 2 ** 30;
}
/** π enclosed: 3.14159265358979 < π < 3.14159265358980. */
const PI_LO = q(314159265358979n, 10n ** 14n), PI_HI = q(314159265358980n, 10n ** 14n);
const TAN20 = q(91n, 250n);

// ---------------------------------------------------------------- the fixture
const isInt = (x: unknown, lo: number, hi: number): x is number => typeof x === "number" && Number.isInteger(x) && x >= lo && x <= hi;
function meshProblem(m: GearMesh): string | null {
  if (!m || typeof m !== "object" || typeof m.id !== "string") return "a mesh is malformed";
  if (!isInt(m.driver, 4, 1000) || !isInt(m.driven, 4, 1000)) return `mesh ${m.id}: tooth counts must be integers 4..1000`;
  if (!isInt(m.moduleMicro, 20, 20000) || !isInt(m.centreDistanceMicro, 1, 10 ** 7) || !isInt(m.depthLossMicro, 0, 10 ** 5)) return `mesh ${m.id}: module, centre distance and depth loss must be integer µm in range`;
  if (!Array.isArray(m.backlashMicro) || m.backlashMicro.length !== 2 || !isInt(m.backlashMicro[0], 0, 10 ** 5) || !isInt(m.backlashMicro[1], m.backlashMicro[0], 10 ** 5)) return `mesh ${m.id}: the backlash must be an integer µm band [lo, hi]`;
  return null;
}
export const periodOf = (f: GoingTrainFixture): readonly [number, number] => (typeof f.periodMicros === "number" ? [f.periodMicros, f.periodMicros] : [f.periodMicros[0], f.periodMicros[1]]);
export function goingTrainFixtureProblem(f: GoingTrainFixture): string | null {
  if (!f || typeof f !== "object" || !f.escapement) return "the fixture is malformed";
  const e = escapementFixtureProblem(f.escapement);
  if (e) return `the escapement: ${e}`;
  const T = typeof f.periodMicros === "number" ? [f.periodMicros, f.periodMicros] : Array.isArray(f.periodMicros) && f.periodMicros.length === 2 ? f.periodMicros : null;
  if (!T || !isInt(T[0], 1000, 10 ** 9) || !isInt(T[1], T[0] as number, 10 ** 9)) return "the period must be an integer µs (or interval lo ≤ hi), 1000..10⁹";
  if (!Array.isArray(f.train) || f.train.length < 1 || f.train.length > 6) return "the train must have 1..6 meshes";
  if (!Array.isArray(f.motionWork) || f.motionWork.length !== 2) return "the motion work must have two meshes";
  for (const m of [...f.train, ...f.motionWork]) { const p = meshProblem(m); if (p) return p; }
  if (new Set([...f.train, ...f.motionWork].map((m) => m.id)).size !== f.train.length + 2) return "mesh ids must be distinct";
  if (f.motionWork[0].centreDistanceMicro !== f.motionWork[1].centreDistanceMicro) return "the motion work's two meshes must share one centre distance (the hour wheel rides the cannon pinion)";
  if (!isInt(f.horizonHours, 1, 8760) || !isInt(f.toleranceSeconds, 0, 86400) || !isInt(f.playLimitArcmin, 1, 21600)) return "the run (1..8760 h), tolerance (0..86400 s) and play limit (1..21600′) must be integers";
  return null;
}

// ---------------------------------------------------------------- the derivation
const ratioOf = (ms: readonly GearMesh[]) => ms.reduce((r, m) => qmul(r, q(BigInt(m.driven), BigInt(m.driver))), ONEQ);
const pair = (a: Q, b: Q): readonly [Rat, Rat] => [rs(a), rs(b)];
/** A mesh's standard distance, depth loss, backlash band, and its driven arbor's play in radians (before carrying). */
function meshNumbers(m: GearMesh) {
  const standard = q(BigInt(m.moduleMicro * (m.driver + m.driven)), 2n), loss = qsub(qi(m.centreDistanceMicro), standard);
  const open = qcmp(loss, ZQ) > 0 ? qmul(qmul(qi(2), loss), TAN20) : ZQ;
  const j: [Q, Q] = [qi(m.backlashMicro[0]), qadd(qi(m.backlashMicro[1]), open)];
  const r = q(BigInt(m.moduleMicro * m.driven), 2n);
  return { standard, loss, j, rad: [qdiv(j[0], r), qdiv(j[1], r)] as [Q, Q] };
}
const arcmin = (rad: readonly [Q, Q]): [Q, Q] => [qdiv(qmul(rad[0], qi(10800)), PI_HI), qdiv(qmul(rad[1], qi(10800)), PI_LO)];
const status3 = (lo: Q, hi: Q, limit: Q): RequirementStatus => (qcmp(hi, limit) <= 0 ? "met" : qcmp(lo, limit) > 0 ? "short" : "not_proven");

export function goingVerdict(stop: GoingStop): MoveVerdict {
  return stop === "certified" ? "clear" : stop === "mesh-jam" || stop === "escapement-blocked" ? "blocked" : "not_proven";
}

function derive(f: GoingTrainFixture, esc: { digest: string; stop: string; teeth: number | null; atLeast: boolean; verdict: string }): GoingClaims {
  const H = qi(f.horizonHours), E = qi(f.toleranceSeconds), limit = qi(f.playLimitArcmin);
  const G = ratioOf(f.train), R = ratioOf(f.motionWork), Ne = BigInt(f.escapement.teeth);
  // Meshes and play: each driven arbor's play carried to its hand by the exact speed ratio.
  const meshes: GoingMesh[] = [];
  let speed = ONEQ, minute: [Q, Q] = [ZQ, ZQ];
  for (const m of f.train) {
    const n = meshNumbers(m);
    speed = qmul(speed, q(BigInt(m.driver), BigInt(m.driven)));
    const p = arcmin([qdiv(n.rad[0], speed), qdiv(n.rad[1], speed)]);
    minute = [qadd(minute[0], p[0]), qadd(minute[1], p[1])];
    meshes.push({ id: m.id, on: "train", standard: rs(n.standard), depthLoss: rs(n.loss), backlash: pair(n.j[0], n.j[1]), play: pair(p[0], p[1]) });
  }
  let hour: [Q, Q] = [qdiv(minute[0], R), qdiv(minute[1], R)], mspeed = ONEQ;
  const hourSpeed = qdiv(ONEQ, R);
  for (const m of f.motionWork) {
    const n = meshNumbers(m);
    mspeed = qmul(mspeed, q(BigInt(m.driver), BigInt(m.driven)));
    const k = qdiv(hourSpeed, mspeed), p = arcmin([qmul(n.rad[0], k), qmul(n.rad[1], k)]);
    hour = [qadd(hour[0], p[0]), qadd(hour[1], p[1])];
    meshes.push({ id: m.id, on: "motion", standard: rs(n.standard), depthLoss: rs(n.loss), backlash: pair(n.j[0], n.j[1]), play: pair(p[0], p[1]) });
  }
  const losses = [...f.train, ...f.motionWork].map((m) => ({ m, loss: meshNumbers(m).loss }));
  const jam = losses.some((x) => qcmp(x.loss, ZQ) < 0), shallow = losses.some((x) => qcmp(x.loss, qi(x.m.depthLossMicro)) > 0);
  const lossLo = losses.reduce((a, x) => qmin(a, x.loss), losses[0]!.loss), lossHi = losses.reduce((a, x) => qmax(a, x.loss), losses[0]!.loss);
  // Rates over the declared period (Hm falls as T grows), when the escapement's count is certified.
  const [Tlo, Thi] = periodOf(f).map((x) => BigInt(x)) as [bigint, bigint];
  const counted = esc.stop === "certified" && esc.teeth !== null && !esc.atLeast;
  const c = BigInt(counted ? esc.teeth! : 0);
  const escAt = (T: bigint) => q(3600n * 1000000n * c, T * Ne);
  const esc2: [Q, Q] = [escAt(Thi), escAt(Tlo)], hm: [Q, Q] = [qmul(esc2[0], G), qmul(esc2[1], G)], hh: [Q, Q] = [qdiv(hm[0], R), qdiv(hm[1], R)];
  const err = { minute: [qsub(hm[0], ONEQ), qsub(hm[1], ONEQ)] as [Q, Q], hour: [qsub(qmul(qi(12), hh[0]), ONEQ), qsub(qmul(qi(12), hh[1]), ONEQ)] as [Q, Q] };
  const day = qi(86400), drift = { minute: pair(qmul(err.minute[0], day), qmul(err.minute[1], day)), hour: pair(qmul(err.hour[0], day), qmul(err.hour[1], day)) };
  // Per hand: within E up to t₁ = E/max|r| (null: for ever), out past t₂ = E/min|r| (null: never proven), in hours.
  const hand = (r: [Q, Q]) => {
    const maxAbs = qmax(qabs(r[0]), qabs(r[1])), minAbs = qcmp(r[0], ZQ) <= 0 && qcmp(r[1], ZQ) >= 0 ? ZQ : qmin(qabs(r[0]), qabs(r[1]));
    const t1 = maxAbs.n === 0n ? null : qdiv(E, qmul(maxAbs, qi(3600))), t2 = minAbs.n === 0n ? null : qdiv(E, qmul(minAbs, qi(3600)));
    const status: RequirementStatus = t1 === null || qcmp(t1, H) >= 0 ? "met" : t2 !== null && qcmp(t2, H) < 0 ? "short" : "not_proven";
    return { t1, t2, status };
  };
  const hands = { minute: hand(err.minute), hour: hand(err.hour) };
  const pendulumFast = qcmp(qdiv(qmul(qmul(qi(2), PI_HI), qOfDouble(f.escapement.arc)), q(Tlo, 1000000n)), qOfDouble(f.escapement.maxSpeed)) > 0;
  let stop: GoingStop;
  if (esc.stop !== "certified") stop = esc.verdict === "blocked" ? "escapement-blocked" : "escapement-not-proven";
  else if (esc.teeth === null || esc.atLeast) stop = "escapement-not-proven";
  else if (pendulumFast) stop = "pendulum-too-fast";
  else if (jam) stop = "mesh-jam";
  else if (shallow) stop = "mesh-shallow";
  else if (hands.minute.status === "short" || hands.hour.status === "short") stop = "drift-exceeds";
  else if (hands.minute.status === "not_proven" || hands.hour.status === "not_proven") stop = "drift-unresolved";
  else stop = "certified";
  const timed = stop === "certified" || stop === "drift-exceeds" || stop === "drift-unresolved";
  let v = ZQ;
  if (timed) { v = H; for (const h of [hands.minute, hands.hour]) if (h.t1 !== null) v = qmin(v, h.t1); }
  const out = (["minute", "hour"] as const).find((k) => timed && hands[k].status === "short");
  const exceeds = out ? { hand: out, at: rs(hands[out].t2!) } : null;
  const rateRow = (id: GoingRow["id"], requirement: string, required: Q, x: [Q, Q], h: typeof hands.minute): GoingRow =>
    ({ id, requirement, unit: "turns/h", required: rs(required), achieved: counted ? pair(x[0], x[1]) : [null, null], status: timed ? h.status : "not_proven" });
  const rows: GoingRow[] = [
    rateRow("minute-hand-one-turn-per-hour", `The minute hand makes exactly 1 turn an hour: within ±${f.toleranceSeconds} s of true time over ${f.horizonHours} h`, ONEQ, hm, hands.minute),
    rateRow("hour-hand-twelfth-turn-per-hour", `The hour hand makes exactly 1/12 turn an hour (motion work 12:1): within ±${f.toleranceSeconds} s over ${f.horizonHours} h`, q(1n, 12n), hh, hands.hour),
    { id: "meshes-centre-distance", requirement: "Every mesh runs at a centre distance at or over standard (m(Z + z)/2), by no more than its declared depth loss", unit: "µm", required: "0", achieved: pair(lossLo, lossHi), status: jam || shallow ? "short" : "met" },
    { id: "minute-hand-play", requirement: `The minute hand's play from the going train's backlash is at most ${f.playLimitArcmin}′`, unit: "arcmin", required: rs(limit), achieved: pair(minute[0], minute[1]), status: status3(minute[0], minute[1], limit) },
    { id: "hour-hand-play", requirement: `The hour hand's play (going train and motion work) is at most ${f.playLimitArcmin}′`, unit: "arcmin", required: rs(limit), achieved: pair(hour[0], hour[1]), status: status3(hour[0], hour[1], limit) },
  ];
  return {
    verdict: goingVerdict(stop), stop, requested: [0, f.horizonHours], verified: [0, floorGrid(v)], verifiedExact: rs(v),
    escapement: { digest: esc.digest, stop: esc.stop, teeth: esc.teeth }, trainRatio: rs(qdiv(ONEQ, G)), motionRatio: rs(R),
    escapeTurnsPerHour: counted ? pair(esc2[0], esc2[1]) : null, minuteTurnsPerHour: counted ? pair(hm[0], hm[1]) : null, hourTurnsPerHour: counted ? pair(hh[0], hh[1]) : null,
    driftPerDay: counted ? drift : null, exceeds, meshes, play: { minute: pair(minute[0], minute[1]), hour: pair(hour[0], hour[1]) }, rows,
  };
}

/** Prove the going train and motion work: the escapement first, then the tooth counts, exactly. */
export function checkGoingTrain(f: GoingTrainFixture): GoingTrainAnswer {
  const problem = goingTrainFixtureProblem(f);
  const escAnswer = checkEscapement(f?.escapement ?? ESCAPEMENT_BASE), escW = escAnswer.witness;
  let claims: GoingClaims;
  if (problem) {
    const zero = ["0", "0"] as const;
    claims = { verdict: "not_proven", stop: "fixture-invalid", requested: [0, isInt(f?.horizonHours, 1, 8760) ? f.horizonHours : 0], verified: [0, 0], verifiedExact: "0",
      escapement: { digest: escW.digest, stop: escAnswer.stop, teeth: escAnswer.count.teeth }, trainRatio: "0", motionRatio: "0",
      escapeTurnsPerHour: null, minuteTurnsPerHour: null, hourTurnsPerHour: null, driftPerDay: null, exceeds: null, meshes: [], play: { minute: zero, hour: zero }, rows: [] };
  } else claims = derive(f, { digest: escW.digest, stop: escAnswer.stop, teeth: escAnswer.count.teeth, atLeast: escAnswer.count.atLeast, verdict: escAnswer.verdict });
  const body: Omit<GoingTrainWitness, "digest"> = { schema: GOING_TRAIN_SCHEMA, fixture: f, escapement: escW, claims, assumes: GOING_TRAIN_ASSUMES };
  return { kind: "going-train", ...claims, assumes: GOING_TRAIN_ASSUMES, witness: { ...body, digest: goingTrainDigest(body) } };
}

/** Whether an answer was proven for this fixture: a fixture changed after the check makes it stale. */
export const goingTrainCurrent = (answer: GoingTrainAnswer, f: GoingTrainFixture) => canonicalJson(answer.witness.fixture) === canonicalJson(f);

/**
 * The toy's fixture (№ 68): a seconds pendulum (double swing 2 s) on № 63's healthy anchor (30 teeth: one turn a
 * minute), centre wheel 64 → third pinion 8, third wheel 60 → escape pinion 8 (60:1), motion work 12/36 · 6/24 (12:1),
 * the hour wheel's mesh at module 0.48 so both motion meshes share 7.2 mm. Synthetic, no real clock's dimensions.
 */
export const GOING_TRAIN_BASE: GoingTrainFixture = {
  escapement: ESCAPEMENT_BASE,
  periodMicros: 2_000_000,
  train: [
    { id: "centre-third", driver: 64, driven: 8, moduleMicro: 500, centreDistanceMicro: 18_040, depthLossMicro: 100, backlashMicro: [20, 50] },
    { id: "third-escape", driver: 60, driven: 8, moduleMicro: 400, centreDistanceMicro: 13_630, depthLossMicro: 100, backlashMicro: [15, 40] },
  ],
  motionWork: [
    { id: "cannon-minute", driver: 12, driven: 36, moduleMicro: 300, centreDistanceMicro: 7_230, depthLossMicro: 80, backlashMicro: [15, 40] },
    { id: "pinion-hour", driver: 6, driven: 24, moduleMicro: 480, centreDistanceMicro: 7_230, depthLossMicro: 80, backlashMicro: [15, 40] },
  ],
  horizonHours: 24,
  toleranceSeconds: 30,
  playLimitArcmin: 60,
};
const withMesh = (ms: readonly GearMesh[], id: string, o: Partial<GearMesh>) => ms.map((m) => (m.id === id ? { ...m, ...o } : m));
/** Presets: healthy; a 59-tooth third wheel (the hands gain 86400/59 s a day); motion work 11:1 (minute wheel 33 at
 * module 0.32: still 7.2 mm); a period of 2 s ± 2 ms (the drift band straddles ±30 s a day); a jammed mesh. */
export const GOING_TRAIN_PRESETS: Readonly<Record<"healthy" | "wheel-59" | "motion-11" | "period-straddles" | "jammed", Partial<GoingTrainFixture>>> = {
  healthy: {},
  "wheel-59": { train: withMesh(GOING_TRAIN_BASE.train, "third-escape", { driver: 59, centreDistanceMicro: 13_430 }) },
  "motion-11": { motionWork: withMesh(GOING_TRAIN_BASE.motionWork, "cannon-minute", { driven: 33, moduleMicro: 320 }) as unknown as readonly [GearMesh, GearMesh] },
  "period-straddles": { periodMicros: [1_998_000, 2_002_000] },
  jammed: { train: withMesh(GOING_TRAIN_BASE.train, "centre-third", { centreDistanceMicro: 17_980 }) },
};

// ================================================================ winding: key, ratchet, click and maintaining power
/**
 * Winding (toy № 68's Key mode). The key turns the barrel arbor at a declared speed ω (degrees a second) through the
 * requested angle; a ratchet wheel of N teeth on the arbor passes under a click held down by its spring. The proof
 * walks the arbor angle θ in cells of the declared resolution, every ratchet tip an edge (going-witness.ts re-derives
 * every cell without importing this file):
 *  - Each tooth's back is a ramp: under the click its depth below the tip circle is D = h·(1 − φ/p), φ the arbor's turn
 *    past the tip just passed, p = 360/N, h the tooth depth. On the ramp the click rides (force-held: its spring's
 *    preload above 0 holds it down, round 11's camReengages on a one-hinge stand-in, the click's pivot its follower).
 *  - At each tip the click falls free from the tip circle, its spring the only drive: its depth y(τ) lies in
 *    [a₀τ²/2, a₁τ²/2], τ = φ/ω the time since the tip, a₀ = F₀/m and a₁ = (F₁ + k·h)/m (preload band F, rate k, the
 *    click's effective mass m at its tip). A cell whose end has y's top above the ramp's bottom is "fall"; the click
 *    lands in the cells from the first that is not, to the first whose end proves y below the ramp ("land"): the
 *    landing depth is the hull of the ramp's depth over the land cells.
 *  - A landing at least the declared engagement e deep holds: released, the arbor runs back at most to that tooth's
 *    locking face, under one pitch. A landing proven shallower slips: the face cannot hold and the arbor runs back past
 *    the tooth (stop "click-slips", witnessed at the angle). Undecided: "click-unresolved" (a finer resolution decides).
 *  - Maintaining power: while the key turns, the barrel's drive to the great wheel is the declared residual (a fusee or
 *    a weight barrel: about 0 or below). A Harrison maintaining spring (rate k, N·mm a degree), tensioned by the going
 *    drive to equilibrium, drives the great wheel instead: Tgoing − k·ω_gw·t, never below 0, ω_gw the great wheel's
 *    going rate. Each cell's drive torque must stay above 0 ("train never reverses while winding"); proven at or below
 *    0 the escape wheel would recoil: "train-reverses", witnessed at the cell.
 * Every stored band is outward-rounded onto the 2^-30 grid; the decisions read the stored numbers, as the checker does.
 */
export const WINDING_SCHEMA = "mutiny.winding/1";
type Band = number | readonly [number, number];
export interface WindingFixture {
  /** N, an integer 6..120. */
  readonly ratchetTeeth: number;
  /** h, the ratchet tooth's depth, mm. */
  readonly toothDepth: number;
  /** e, the least engaged depth on the locking face that holds, mm (0 < e < h). */
  readonly engagement: number;
  /** The click's effective mass at its tip, g, and its arm (pivot to tip), mm. */
  readonly clickMass: number;
  readonly clickArm: number;
  /** The click spring at the tip: preload (N, at the root; a band allowed) and rate (N/mm, ≥ 0). */
  readonly spring: { readonly preload: Band; readonly rate: number };
  /** The key's speed, degrees of arbor a second, and the requested winding, degrees. */
  readonly windingSpeed: number;
  readonly windAngle: number;
  /** The proof resolution: the largest cell, degrees of arbor. */
  readonly resolution: number;
  /** The drive at the great wheel, N·mm: while going, and through the barrel while the key turns. */
  readonly drive: { readonly going: Band; readonly whileWinding: Band };
  /** null: no maintaining power. */
  readonly maintaining: null | { readonly kind: "harrison"; readonly rate: number };
  /** The great wheel's going rate, degrees an hour. */
  readonly greatWheelDegPerHour: number;
}
export type WindPhase = "ride" | "fall" | "land";
export type WindStop = "certified" | "click-slips" | "click-unresolved" | "click-lift-off" | "train-reverses" | "drive-unresolved" | "fixture-invalid";
export interface WindLanding {
  readonly tooth: number;
  /** The arbor angles the click lands between, and its landing depth below the tip circle (mm). */
  readonly from: number;
  readonly to: number;
  readonly depth: I;
}
export interface WindCell {
  readonly a: I;
  /** The ratchet tooth whose back is under the click (0 the first). */
  readonly tooth: number;
  readonly phase: WindPhase;
  /** The ramp's depth under the click over the cell, mm. */
  readonly depth: I;
  /** fall and land cells: the click's fall and the ramp's depth at the cell's end, mm. */
  readonly fallEnd?: I;
  readonly rampEnd?: I;
  /** The drive torque at the great wheel over the cell, N·mm. */
  readonly drive: I;
  /** On the cell that ends a landing. */
  readonly landing?: WindLanding;
}
export interface WindRow {
  readonly id: "click-holds-each-tooth" | "train-never-reverses-while-winding";
  readonly requirement: string;
  readonly unit: string;
  readonly required: number;
  readonly achieved: readonly [number | null, number | null];
  readonly status: RequirementStatus;
}
export interface WindClaims {
  readonly verdict: MoveVerdict;
  readonly stop: WindStop;
  /** Degrees of arbor: requested [0, W]; verified [0, θ]. */
  readonly requested: readonly [number, number];
  readonly verified: readonly [number, number];
  readonly stopCell: WindCell | null;
  readonly landings: readonly WindLanding[];
  /** The most the arbor can run back on a release: one tooth, when every landing holds; null otherwise. */
  readonly backRunTeeth: 1 | null;
  readonly rows: readonly WindRow[];
}
export interface WindingWitness {
  readonly schema: typeof WINDING_SCHEMA;
  readonly fixture: WindingFixture;
  readonly cells: readonly WindCell[];
  readonly claims: WindClaims;
  readonly assumes: readonly Assumption[];
  readonly digest: string;
}
export interface WindingAnswer extends WindClaims {
  readonly kind: "winding";
  readonly cells: readonly WindCell[];
  readonly assumes: readonly Assumption[];
  readonly witness: WindingWitness;
}
export const WINDING_ASSUMES: readonly Assumption[] = [
  { id: "wind-steady-key", statement: "The key turns the arbor at the declared constant speed; a release (or a stroke's end) comes only with the click on a ramp, landed." },
  { id: "wind-radial-click", statement: "The click's tip moves along the ratchet's radius (a long arm); each tooth's back is a straight ramp from root to tip and its locking face radial; the click lands without bounce." },
  { id: "wind-free-fall", statement: "Off a tip the click falls under its spring alone (friction and air neglected), the spring's force between the preload's low end and its high end plus rate × depth." },
  { id: "wind-maintaining", statement: "A Harrison maintaining spring is kept at equilibrium with the going drive until the key turns; its detent holds, and it unwinds at the great wheel's going rate while the key turns." },
];
export const windingDigest = (w: Omit<WindingWitness, "digest">) => sha(w);

const G30 = 2 ** 30;
const store = (x: I): I => [Math.floor(x[0] * G30 - 1) / G30, Math.ceil(x[1] * G30 + 1) / G30];
const bandOf = (x: Band): I => (typeof x === "number" ? [x, x] : [x[0], x[1]]);
const divI = (a: I, b: I) => mul(a, recip(b));

export function windingFixtureProblem(f: WindingFixture): string | null {
  const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  const bandOk = (x: unknown) => fin(x) || (Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1]);
  if (!f || typeof f !== "object" || !f.spring || !f.drive) return "the fixture is malformed";
  if (!(Number.isInteger(f.ratchetTeeth) && f.ratchetTeeth >= 6 && f.ratchetTeeth <= 120)) return "the ratchet must have an integer 6..120 teeth";
  if (![f.toothDepth, f.engagement, f.clickMass, f.clickArm, f.spring.rate, f.windingSpeed, f.windAngle, f.resolution, f.greatWheelDegPerHour].every(fin)) return "every dimension must be finite";
  if (!bandOk(f.spring.preload) || !bandOk(f.drive.going) || !bandOk(f.drive.whileWinding)) return "the preload and drives must be numbers or bands lo ≤ hi";
  if (!(f.toothDepth > 0 && f.engagement > 0 && f.engagement < f.toothDepth && f.clickMass > 0 && f.clickArm > f.toothDepth && f.spring.rate >= 0)) return "depth, engagement (under the depth), mass, arm (over the depth) must be above 0, the rate at least 0";
  if (!(f.windingSpeed > 0 && f.greatWheelDegPerHour >= 0)) return "the key's speed must be above 0 and the great wheel's rate at least 0";
  const p = 360 / f.ratchetTeeth;
  if (!(f.windAngle >= 2 * p && f.windAngle <= 3600)) return "the winding must cover two teeth at least, and at most 10 turns";
  if (!(f.resolution > 0 && f.resolution <= p && f.windAngle / f.resolution <= 50000)) return "the resolution must be above 0, at most a pitch, and give at most 50000 cells";
  if (f.maintaining !== null && !(f.maintaining && f.maintaining.kind === "harrison" && fin(f.maintaining.rate) && f.maintaining.rate > 0)) return "maintaining power must be null or a Harrison spring with a rate above 0";
  return null;
}
/** The cell edges: the resolution's grid and every ratchet tip, 0 → W. */
export function windingEdges(f: WindingFixture): number[] {
  const e: number[] = [];
  for (let k = 0; k * f.resolution < f.windAngle; k++) e.push(k * f.resolution);
  for (let j = 1; (j * 360) / f.ratchetTeeth < f.windAngle; j++) e.push((j * 360) / f.ratchetTeeth);
  e.push(f.windAngle);
  e.sort((x, y) => x - y);
  return e.filter((x, k) => k === 0 || x > e[k - 1]!);
}
const tipAt = (f: WindingFixture, j: number) => (j * 360) / f.ratchetTeeth;

/** The click as a one-hinge follower held down by its spring's preload: camReengages' stand-in. */
function clickChain(f: WindingFixture): PlanarChain {
  const F = bandOf(f.spring.preload), L = f.clickArm;
  return {
    ground: "frame", driver: "spin", links: [{ id: "frame" }, { id: "ratchet" }, { id: "click" }],
    joints: [
      { id: "spin", kind: "R", a: "frame", b: "ratchet", at: { a: [0, -L], b: [0, 0] } },
      { id: "pivot", kind: "R", a: "frame", b: "click", at: { a: [0, 0], b: [0, 0] } },
      { id: "face", kind: "C", a: "ratchet", b: "click", closure: "force", point: [L, 0],
        path: [{ kind: "line", from: [L, -1], to: [L, 1] }],
        hold: { cam: "left", on: "pivot", spring: { rate: 0, preload: [F[0], F[1]], at: [L, 0], dir: [0, 1] }, maxSpeed: f.windingSpeed } },
    ],
  };
}

export const windVerdict = (stop: WindStop): MoveVerdict => (stop === "certified" ? "clear" : "not_proven");
export function windRows(f: WindingFixture, stop: WindStop, landings: readonly WindLanding[], drives: readonly I[]): WindRow[] {
  const lo = landings.length ? Math.min(...landings.map((l) => l.depth[0])) : null, hi = landings.length ? Math.min(...landings.map((l) => l.depth[1])) : null;
  const dlo = drives.length ? Math.min(...drives.map((d) => d[0])) : null, dhi = drives.length ? Math.min(...drives.map((d) => d[1])) : null;
  const clickStatus: RequirementStatus = stop === "click-slips" ? "short" : stop === "certified" && landings.length ? "met" : "not_proven";
  const driveStatus: RequirementStatus = stop === "train-reverses" ? "short" : stop === "certified" ? "met" : "not_proven";
  return [
    { id: "click-holds-each-tooth", requirement: `The click re-engages each tooth at least ${f.engagement} mm deep, so the arbor never runs back by more than one tooth`, unit: "mm", required: f.engagement, achieved: [lo, hi], status: clickStatus },
    { id: "train-never-reverses-while-winding", requirement: "The train keeps a positive drive torque throughout winding (the escape wheel never recoils)", unit: "N·mm", required: 0, achieved: [dlo, dhi], status: driveStatus },
  ];
}

/** Prove a winding: the click on every tooth and the drive at the great wheel, cell by cell. */
export function checkWinding(f: WindingFixture): WindingAnswer {
  const problem = windingFixtureProblem(f);
  const requested: readonly [number, number] = [0, Number.isFinite(f?.windAngle) ? f.windAngle : 0];
  const cells: WindCell[] = [], landings: WindLanding[] = [], drives: I[] = [];
  let stop: WindStop = "certified", stopCell: WindCell | null = null;
  if (problem) stop = "fixture-invalid";
  else {
    const edges = windingEdges(f), p = divI(pt(360), pt(f.ratchetTeeth)), h = f.toothDepth, w = pt(f.windingSpeed);
    const F = bandOf(f.spring.preload), acc = divI(mul([F[0], F[1] + f.spring.rate * h], pt(1e6)), pt(f.clickMass)), half = mul(acc, pt(0.5));
    const Tww = bandOf(f.drive.whileWinding), Tgo = bandOf(f.drive.going), mp = f.maintaining, gw = divI(pt(f.greatWheelDegPerHour), pt(3600));
    const fallDeg = (h / f.clickArm) * (180 / Math.PI);
    const held = camReengages(clickChain(f), "face", 0, fallDeg);
    let tooth = 0, state: "ride" | "fall" | "land" = "ride", landFrom = 0, landBand: I | null = null;
    const halt = (s: WindStop, c: WindCell) => { stop = s; stopCell = c; };
    for (let k = 0; k + 1 < edges.length; k++) {
      const a: I = [edges[k]!, edges[k + 1]!];
      // A tip: the click leaves it and falls; still unlanded from the tooth before, it may have skipped a tooth.
      const atTip = a[0] === tipAt(f, tooth + 1), skipped = atTip && state !== "ride";
      if (atTip) { tooth++; state = "fall"; }
      const tip = tipAt(f, tooth), phi = sub(a, pt(tip)), depth = store(sub(pt(h), mul(pt(h), divI(phi, p))));
      // The drive at the great wheel over the cell's time.
      const t = divI(a, w);
      let aux: I = [0, 0];
      if (mp) { const x = sub(Tgo, mul(mul(pt(mp.rate), gw), t)); aux = [Math.max(0, x[0]), Math.max(0, x[1])]; }
      const drive = store(add(Tww, aux));
      const base = { a, tooth, depth, drive };
      if (k === 0 && !held?.driven) { halt("click-lift-off", { ...base, phase: "ride" }); break; }
      if (skipped) { drives.push(drive); halt("click-unresolved", { ...base, phase: "fall" }); break; }
      if (drive[1] <= 0) { drives.push(drive); halt("train-reverses", { ...base, phase: state }); break; }
      if (!(drive[0] > 0)) { drives.push(drive); halt("drive-unresolved", { ...base, phase: state }); break; }
      if (state === "ride") { cells.push({ ...base, phase: "ride" }); drives.push(drive); continue; }
      const phi1 = sub(pt(a[1]), pt(tip)), tau1 = divI(phi1, w);
      const fallEnd = store(mul(half, sqr(tau1))), rampEnd = store(sub(pt(h), mul(pt(h), divI(phi1, p))));
      if (state === "fall" && fallEnd[1] < rampEnd[0]) { cells.push({ ...base, phase: "fall", fallEnd, rampEnd }); drives.push(drive); continue; }
      if (state === "fall") { state = "land"; landFrom = a[0]; landBand = depth; }
      else landBand = [Math.min(landBand![0], depth[0]), Math.max(landBand![1], depth[1])];
      if (!(fallEnd[0] >= rampEnd[1])) { cells.push({ ...base, phase: "land", fallEnd, rampEnd }); drives.push(drive); continue; }
      const landing: WindLanding = { tooth, from: landFrom, to: a[1], depth: landBand! }, cell: WindCell = { ...base, phase: "land", fallEnd, rampEnd, landing };
      if (landing.depth[1] < f.engagement) { drives.push(drive); landings.push(landing); halt("click-slips", cell); break; }
      if (!(landing.depth[0] >= f.engagement)) { drives.push(drive); halt("click-unresolved", cell); break; }
      cells.push(cell); drives.push(drive); landings.push(landing); state = "ride";
    }
  }
  const verified: readonly [number, number] = [0, cells.length ? cells.at(-1)!.a[1] : 0];
  const rows = problem ? [] : windRows(f, stop, landings, drives);
  const claims: WindClaims = { verdict: windVerdict(stop), stop, requested, verified, stopCell, landings, backRunTeeth: rows[0]?.status === "met" ? 1 : null, rows };
  const body: Omit<WindingWitness, "digest"> = { schema: WINDING_SCHEMA, fixture: f, cells, claims, assumes: WINDING_ASSUMES };
  return { kind: "winding", ...claims, cells, assumes: WINDING_ASSUMES, witness: { ...body, digest: windingDigest(body) } };
}
export const windingCurrent = (answer: WindingAnswer, f: WindingFixture) => canonicalJson(answer.witness.fixture) === canonicalJson(f);

/** The click's closed-form landing depth for a point spring force F (no rate): h − k·τ*, (F/m)τ*²/2 = h − kτ*, k = hω/p (engine floats, for the tests and the toy's drawing only). */
export function windLandingClosedForm(f: WindingFixture, force: number): number {
  const p = 360 / f.ratchetTeeth, k = (f.toothDepth * f.windingSpeed) / p, a = (force * 1e6) / f.clickMass;
  const tau = (-k + Math.sqrt(k * k + 2 * a * f.toothDepth)) / a;
  return f.toothDepth - k * tau;
}

/** The toy's Key-mode fixture (№ 68): a 24-tooth ratchet, a click held by 0.25–0.30 N, wound half a turn a second through a turn, Harrison's maintaining power on. Synthetic. */
export const WINDING_BASE: WindingFixture = {
  ratchetTeeth: 24, toothDepth: 1.2, engagement: 0.4, clickMass: 1.5, clickArm: 10, spring: { preload: [0.25, 0.3], rate: 0.05 },
  windingSpeed: 180, windAngle: 360, resolution: 0.1, drive: { going: [400, 450], whileWinding: [-5, -0.5] }, maintaining: { kind: "harrison", rate: 20 }, greatWheelDegPerHour: 30,
};
/** Key-mode presets: healthy (Harrison maintaining power on); a weak click (0.3 mN: lands 0.35 mm deep, under the
 * 0.4 mm face, and slips); no maintaining power (the barrel's residual drive while winding is −5 .. −0.5 N·mm: the
 * train reverses from the first cell); a click face at the resolution's edge (0.4 mN lands ≈ 0.4057 mm deep against a
 * 0.405 mm face: 0.1° cannot decide it, 0.01° does). */
export const WINDING_PRESETS: Readonly<Record<"healthy" | "weak-click" | "no-maintaining" | "click-edge", Partial<WindingFixture>>> = {
  healthy: {},
  "weak-click": { spring: { preload: 0.0003, rate: 0 } },
  "no-maintaining": { maintaining: null },
  "click-edge": { spring: { preload: 0.0004, rate: 0 }, engagement: 0.405 },
};
