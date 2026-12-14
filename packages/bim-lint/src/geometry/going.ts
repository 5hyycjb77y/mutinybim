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
import { checkEscapement, escapementFixtureProblem, ESCAPEMENT_BASE, type EscapementFixture, type EscapementWitness } from "./escapement";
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
