// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for the validated elastica (elastica.ts, leaf-stage.ts; witness `mutiny.elastica/1`).
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward through
 * a BigUint64Array view, as chain-witness.ts:93–101), its own sin and cos (a Taylor series in + − × ÷ after reducing
 * by an enclosure of π/2, with the Lagrange remainder: no engine libm), its own Taylor jets of the elastica, its own
 * canonical JSON and SHA-256. It never searches and never integrates adaptively: it reads the stored mesh, boxes
 * and preconditioner and verifies, in its own arithmetic:
 *
 *  1. The digests: `digest` over the declared view (schema, kind, problem, assumes, claims), `storedDigest` over
 *     everything as written.
 *  2. The load box from the declared problem (α, β, or the stage's [cLo, cHi]) and the model's range (follower
 *     loads refused, slenderness, load ratios, axial strain): a stored root must hold its own; an out-of-range
 *     problem must answer not_proven with the gate's code.
 *  3. The tiling: a cantilever's k-d tree splits its root box exactly (every child shares the cut, every leaf band
 *     is one tree leaf, used once); a stage's bands run from q = 0, each starting where the last stopped, to the
 *     certified end.
 *  4. Per band: the midpoint m inside X; every Picard inclusion (the rough state box at m and at X over the band,
 *     the rough variational box over that state box) strict; the parametric Krawczyk test K(X; P) ⊂ int X with the
 *     stored Y, J from the variational Taylor step with its remainder over the rough boxes.
 *  5. The links: every two bands that touch hold one root on their common face, K(Xa; face) ⊆ Xb or the reverse.
 *  6. Every stored per-band claim holds its own (tip angle and position; Astra's peak lower bound with its node, and
 *     the upper bound over each segment's Taylor range; the Jacobi field and the stability verdict, which must be
 *     implied by its own; the stage's pieces, each read through K(X; piece), its stability margin with G, home,
 *     load ratios and the reversible-limit gate). Then the answer's claims are re-derived from the stored (checked)
 *     band claims and compared, so solver and checker classify the same numbers.
 */
type Iv = readonly [number, number];
export type ElasticaFault = "schema" | "digest" | "problem" | "gate" | "tiling" | "band" | "picard" | "krawczyk" | "link" | "claims" | "rows";
export type ElasticaCheck =
  | { readonly ok: true; readonly kind: string; readonly bands: number; readonly status: readonly string[] }
  | { readonly ok: false; readonly fault: ElasticaFault; readonly detail: string };

// ---------------------------------------------------------------- own interval arithmetic
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const iv = (lo: number, hi: number): Iv => [nextDown(lo), nextUp(hi)];
const P0 = (x: number): Iv => [x, x];
const Z: Iv = [0, 0], ONE: Iv = [1, 1];
const add = (a: Iv, b: Iv): Iv => iv(a[0] + b[0], a[1] + b[1]);
const sub = (a: Iv, b: Iv): Iv => iv(a[0] - b[1], a[1] - b[0]);
const neg = (a: Iv): Iv => [-a[1], -a[0]];
function mul(a: Iv, b: Iv): Iv {
  const p0 = a[0] * b[0], p1 = a[0] * b[1], p2 = a[1] * b[0], p3 = a[1] * b[1];
  return iv(Math.min(p0, p1, p2, p3), Math.max(p0, p1, p2, p3));
}
const sc = (s: number, a: Iv): Iv => mul([s, s], a);
const dk = (a: Iv, k: number): Iv => iv(a[0] / k, a[1] / k);
function div(a: Iv, b: Iv): Iv {
  if (!(b[0] > 0 || b[1] < 0)) return [-Infinity, Infinity];
  const p = [a[0] / b[0], a[0] / b[1], a[1] / b[0], a[1] / b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const sq = (a: Iv): Iv => (a[0] >= 0 ? iv(a[0] * a[0], a[1] * a[1]) : a[1] <= 0 ? iv(a[1] * a[1], a[0] * a[0]) : [0, nextUp(Math.max(a[0] * a[0], a[1] * a[1]))]);
const sqrtC = (a: Iv): Iv => iv(Math.sqrt(Math.max(0, a[0])), Math.sqrt(Math.max(0, a[1])));
const magC = (a: Iv) => Math.max(Math.abs(a[0]), Math.abs(a[1]));
const migC = (a: Iv) => Math.max(0, a[0], -a[1]);
const inner = (a: Iv, b: Iv) => a[0] <= a[1] && a[0] > b[0] && a[1] < b[1];
const holds = (outer: Iv, x: Iv) => outer[0] <= x[0] && x[1] <= outer[1];
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1]) && (x[0] as number) <= (x[1] as number);
const isIvs = (x: unknown, n: number): x is Iv[] => Array.isArray(x) && x.length === n && x.every(isIv);
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

// ---------------------------------------------------------------- own trig: series after reduction by π/2
const PI_C: Iv = [3.141592653589793, 3.1415926535897936];
const HP: Iv = [PI_C[0] / 2, PI_C[1] / 2];
const NHP: Iv = [-HP[1], -HP[0]];
function scSmall(r: Iv): [Iv, Iv] {
  const r2 = sq(r);
  let s: Iv = ONE, c: Iv = ONE;
  for (let j = 13; j >= 1; j--) {
    s = sub(ONE, mul(dk(r2, 2 * j * (2 * j + 1)), s));
    c = sub(ONE, mul(dk(r2, (2 * j - 1) * (2 * j)), c));
  }
  s = mul(r, s);
  const m: Iv = [magC(r), magC(r)];
  let t: Iv = ONE;
  for (let k = 1; k <= 28; k++) t = dk(mul(t, m), k);
  const ec = t[1], es = dk(mul(t, m), 29)[1];
  return [[nextDown(s[0] - es), nextUp(s[1] + es)], [nextDown(c[0] - ec), nextUp(c[1] + ec)]];
}
const cl = (x: Iv): Iv => [Math.max(-1, x[0]), Math.min(1, x[1])];
function scPt(x: number): [Iv, Iv] {
  if (!(Math.abs(x) <= 2 ** 20)) return [[-1, 1], [-1, 1]];
  const k = Math.round(x / HP[0]);
  const [s, c] = scSmall(sub(P0(x), mul(P0(k), HP)));
  const q = (((k % 4) + 4) % 4) | 0;
  const r: [Iv, Iv] = q === 0 ? [s, c] : q === 1 ? [c, neg(s)] : q === 2 ? [neg(s), neg(c)] : [neg(c), s];
  return [cl(r[0]), cl(r[1])];
}
function hits(t: Iv, at: Iv): boolean {
  const k0 = Math.floor((t[0] - at[1]) / (2 * PI_C[0])) - 1, k1 = Math.ceil((t[1] - at[0]) / (2 * PI_C[0])) + 1;
  if (!(k1 - k0 < 16)) return true;
  for (let k = k0; k <= k1; k++) { const p = add(at, mul(P0(2 * k), PI_C)); if (p[1] >= t[0] && p[0] <= t[1]) return true; }
  return false;
}
function sinCos(t: Iv): [Iv, Iv] {
  if (!(t[1] - t[0] < 6) || !(Math.abs(t[0]) <= 2 ** 20 && Math.abs(t[1]) <= 2 ** 20)) return [[-1, 1], [-1, 1]];
  const [sa, ca] = scPt(t[0]);
  if (t[0] === t[1]) return [sa, ca];
  const [sb, cb] = scPt(t[1]);
  return [cl([hits(t, NHP) ? -1 : Math.min(sa[0], sb[0]), hits(t, HP) ? 1 : Math.max(sa[1], sb[1])]),
    cl([hits(t, PI_C) ? -1 : Math.min(ca[0], cb[0]), hits(t, Z) ? 1 : Math.max(ca[1], cb[1])])];
}

// ---------------------------------------------------------------- own Taylor jets of θ′ = κ, κ′ = −α cos θ − β sin θ
interface Tn { th: Iv[]; ka: Iv[]; c: Iv[]; s: Iv[]; al: Iv; be: Iv }
interface Jt { th: Iv[]; ka: Iv[]; c: Iv[]; s: Iv[]; d: Tn[] }
function jets(th0: Iv, ka0: Iv, al: Iv, be: Iv, n: number, seeds: readonly { th: Iv; ka: Iv; al: Iv; be: Iv }[]): Jt {
  const [s0, c0] = sinCos(th0);
  const J: Jt = { th: [th0], ka: [ka0], c: [c0], s: [s0], d: seeds.map((q) => ({ th: [q.th], ka: [q.ka], c: [mul(neg(s0), q.th)], s: [mul(c0, q.th)], al: q.al, be: q.be })) };
  for (let K = 1; K <= n; K++) {
    const k = K - 1;
    J.th[K] = dk(J.ka[k]!, K);
    J.ka[K] = dk(neg(add(mul(al, J.c[k]!), mul(be, J.s[k]!))), K);
    for (const t of J.d) {
      t.th[K] = dk(t.ka[k]!, K);
      t.ka[K] = dk(neg(add(add(mul(t.al, J.c[k]!), mul(al, t.c[k]!)), add(mul(t.be, J.s[k]!), mul(be, t.s[k]!)))), K);
    }
    let ss = Z, cc = Z;
    for (let j = 1; j <= K; j++) { const a = sc(j, J.th[j]!); ss = add(ss, mul(a, J.c[K - j]!)); cc = add(cc, mul(a, J.s[K - j]!)); }
    J.s[K] = dk(ss, K); J.c[K] = dk(neg(cc), K);
    for (const t of J.d) {
      let ds = Z, dc = Z;
      for (let j = 1; j <= K; j++) {
        const a = sc(j, J.th[j]!), b = sc(j, t.th[j]!);
        ds = add(ds, add(mul(b, J.c[K - j]!), mul(a, t.c[K - j]!)));
        dc = add(dc, add(mul(b, J.s[K - j]!), mul(a, t.s[K - j]!)));
      }
      t.s[K] = dk(ds, K); t.c[K] = dk(neg(dc), K);
    }
  }
  return J;
}
const powk = (h: number, k: number) => { let r = 1; for (let i = 0; i < k; i++) r *= h; return r; };
function series(a: readonly Iv[], h: number, n: number): Iv { let s = Z, hk = 1; for (let k = 0; k <= n; k++) { s = add(s, sc(hk, a[k]!)); hk *= h; } return s; }
function posSeries(a: readonly Iv[], h: number, n: number): Iv { let s = Z, hk = h; for (let k = 1; k <= n; k++) { s = add(s, sc(hk, dk(a[k - 1]!, k))); hk *= h; } return s; }
interface Rb { readonly T: Iv; readonly K: Iv }
function flow(th0: Iv, ka0: Iv, al: Iv, be: Iv, h: number, n: number, r: Rb) {
  const J = jets(th0, ka0, al, be, n, []), R = jets(r.T, r.K, al, be, n, []), hn = powk(h, n + 1);
  return {
    th: add(series(J.th, h, n), sc(hn, dk(R.ka[n]!, n + 1))),
    ka: add(series(J.ka, h, n), sc(hn, dk(neg(add(mul(al, R.c[n]!), mul(be, R.s[n]!))), n + 1))),
    dx: add(posSeries(J.c, h, n), sc(hn, dk(R.c[n]!, n + 1))),
    dy: add(posSeries(J.s, h, n), sc(hn, dk(R.s[n]!, n + 1))),
  };
}
function kappaRange(th0: Iv, ka0: Iv, al: Iv, be: Iv, h: number, n: number, r: Rb): Iv {
  const J = jets(th0, ka0, al, be, n, []), R = jets(r.T, r.K, al, be, n, []);
  let acc = ka0, hk = h;
  for (let k = 1; k <= n; k++) { acc = add(acc, mul(J.ka[k]!, [0, hk])); hk *= h; }
  acc = add(acc, mul(dk(neg(add(mul(al, R.c[n]!), mul(be, R.s[n]!))), n + 1), [0, hk]));
  const m: Iv = [Math.max(acc[0], r.K[0]), Math.min(acc[1], r.K[1])];
  return m[0] <= m[1] ? m : r.K;
}
const e1 = (d: number, k: number): Iv => (d === k ? ONE : Z);
function varFlow(th0: Iv, ka0: Iv, al: Iv, be: Iv, h: number, n: number, D: number, r: Rb, W: readonly (readonly Iv[])[]) {
  const J = jets(th0, ka0, al, be, n, Array.from({ length: D }, (_, d) => ({ th: e1(d, 0), ka: e1(d, 1), al: e1(d, 2), be: e1(d, 3) })));
  const R = jets(r.T, r.K, al, be, n, Array.from({ length: D }, (_, d) => ({ th: W[0]![d]!, ka: W[1]![d]!, al: e1(d, 2), be: e1(d, 3) })));
  const hn = powk(h, n + 1), S: Iv[][] = [[], []], SX: Iv[] = [], SY: Iv[] = [];
  for (let d = 0; d < D; d++) {
    const t = J.d[d]!, u = R.d[d]!;
    S[0]![d] = add(series(t.th, h, n), sc(hn, dk(u.ka[n]!, n + 1)));
    S[1]![d] = add(series(t.ka, h, n), sc(hn, dk(neg(add(add(mul(u.al, R.c[n]!), mul(al, u.c[n]!)), add(mul(u.be, R.s[n]!), mul(be, u.s[n]!)))), n + 1)));
    SX[d] = add(posSeries(t.c, h, n), sc(hn, dk(u.c[n]!, n + 1)));
    SY[d] = add(posSeries(t.s, h, n), sc(hn, dk(u.s[n]!, n + 1)));
  }
  return { S, SX, SY };
}
function picardStateOk(th0: Iv, ka0: Iv, al: Iv, be: Iv, h: number, r: Rb): boolean {
  const H: Iv = [0, h], [sT, cT] = sinCos(r.T);
  return inner(add(th0, mul(H, r.K)), r.T) && inner(add(ka0, mul(H, neg(add(mul(al, cT), mul(be, sT))))), r.K);
}
function picardVarOk(T: Iv, al: Iv, be: Iv, h: number, D: number, W: readonly (readonly Iv[])[]): boolean {
  const H: Iv = [0, h], [sT, cT] = sinCos(T), q = sub(mul(al, sT), mul(be, cT));
  for (let d = 0; d < D; d++) {
    const f: Iv = d === 2 ? neg(cT) : d === 3 ? neg(sT) : Z;
    if (!inner(add(e1(d, 0), mul(H, W[1]![d]!)), W[0]![d]!)) return false;
    if (!inner(add(e1(d, 1), mul(H, add(mul(q, W[0]![d]!), f))), W[1]![d]!)) return false;
  }
  return true;
}

// ---------------------------------------------------------------- the shooting system (restated, not imported)
interface Lay { kind: "cantilever" | "leaf-stage"; M: number; n: number; D: number; nl: number; ls: number; dim: number; w: number; yb: [number, number]; a: [number, number]; fd: [number, number] }
const off = (L: Lay, l: number) => l * L.ls;
const thC = (L: Lay, l: number, i: number) => (i === 0 ? -1 : off(L, l) + 2 * i - 1);
const kaC = (L: Lay, l: number, i: number) => (i === 0 ? off(L, l) : i < L.M ? off(L, l) + 2 * i : L.kind === "leaf-stage" ? off(L, l) + 2 * L.M : -1);
const alC = (L: Lay, l: number) => (L.kind === "leaf-stage" ? off(L, l) + 2 * L.M + 1 : -1);
const beC = (L: Lay, l: number) => (L.kind === "leaf-stage" ? off(L, l) + 2 * L.M + 2 : -1);
const val = (u: readonly Iv[], c: number): Iv => (c < 0 ? Z : u[c]!);
const ld = (L: Lay, u: readonly Iv[], P: readonly Iv[], l: number): [Iv, Iv] => (L.kind === "cantilever" ? [P[0]!, P[1]!] : [u[alC(L, l)]!, u[beC(L, l)]!]);
function Fsys(L: Lay, u: readonly Iv[], P: readonly Iv[], rough: readonly (readonly Rb[])[]): Iv[] {
  const F: Iv[] = new Array(L.dim), h = 1 / L.M, X: Iv[] = [], Y: Iv[] = [];
  for (let l = 0; l < L.nl; l++) {
    const [al, be] = ld(L, u, P, l);
    let x = Z, y = Z;
    for (let i = 0; i < L.M; i++) {
      const f = flow(val(u, thC(L, l, i)), val(u, kaC(L, l, i)), al, be, h, L.n, rough[l]![i]!);
      F[off(L, l) + 2 * i] = sub(f.th, val(u, thC(L, l, i + 1)));
      F[off(L, l) + 2 * i + 1] = sub(f.ka, val(u, kaC(L, l, i + 1)));
      x = add(x, f.dx); y = add(y, f.dy);
    }
    X.push(x); Y.push(y);
  }
  if (L.kind === "leaf-stage") {
    const r0 = off(L, 0) + 2 * L.M, r1 = off(L, 1) + 2 * L.M, q = P[0]!, phi = u[thC(L, 0, L.M)]!, [sp, cp] = sinCos(phi);
    F[r0] = sub(u[thC(L, 1, L.M)]!, phi);
    F[r0 + 1] = add(sub(X[1]!, X[0]!), sc(L.w, sp));
    F[r0 + 2] = sub(sub(Y[1]!, Y[0]!), sc(L.w, sub(cp, ONE)));
    F[r1] = sub(add(u[alC(L, 0)]!, u[alC(L, 1)]!), sc(L.fd[1], q));
    F[r1 + 1] = add(add(u[beC(L, 0)]!, u[beC(L, 1)]!), sc(L.fd[0], q));
    const rx = sub(sc(L.a[0], cp), sc(L.a[1], sp)), ry = add(sc(L.a[0], sp), sc(L.a[1], cp));
    let mo = neg(mul(sub(sc(L.fd[1], rx), sc(L.fd[0], ry)), q));
    for (let l = 0; l < 2; l++) {
      const y = L.yb[l]!;
      mo = add(add(mo, add(sc(-y, mul(sp, u[alC(L, l)]!)), sc(y, mul(cp, u[beC(L, l)]!)))), u[kaC(L, l, L.M)]!);
    }
    F[r1 + 2] = mo;
  }
  return F;
}
function Jsys(L: Lay, X: readonly Iv[], P: readonly Iv[], rb: readonly (readonly Rb[])[], rv: readonly (readonly (readonly (readonly Iv[])[])[])[]) {
  const rows = Array.from({ length: L.dim }, () => new Map<number, Iv>()), h = 1 / L.M, S: Iv[][][][] = [];
  const put = (r: number, c: number, v: Iv) => { if (c >= 0) { const p = rows[r]!.get(c); rows[r]!.set(c, p ? add(p, v) : v); } };
  const dX: Map<number, Iv>[] = [], dY: Map<number, Iv>[] = [];
  for (let l = 0; l < L.nl; l++) {
    const [al, be] = ld(L, X, P, l), mx = new Map<number, Iv>(), my = new Map<number, Iv>(), Sl: Iv[][][] = [];
    for (let i = 0; i < L.M; i++) {
      const v = varFlow(val(X, thC(L, l, i)), val(X, kaC(L, l, i)), al, be, h, L.n, L.D, rb[l]![i]!, rv[l]![i]!);
      const cols = [thC(L, l, i), kaC(L, l, i), alC(L, l), beC(L, l)];
      for (let d = 0; d < L.D; d++) {
        const c = cols[d]!;
        put(off(L, l) + 2 * i, c, v.S[0]![d]!); put(off(L, l) + 2 * i + 1, c, v.S[1]![d]!);
        if (c >= 0) { mx.set(c, mx.has(c) ? add(mx.get(c)!, v.SX[d]!) : v.SX[d]!); my.set(c, my.has(c) ? add(my.get(c)!, v.SY[d]!) : v.SY[d]!); }
      }
      put(off(L, l) + 2 * i, thC(L, l, i + 1), [-1, -1]);
      put(off(L, l) + 2 * i + 1, kaC(L, l, i + 1), [-1, -1]);
      Sl.push([[v.S[0]![0]!, v.S[0]![1]!], [v.S[1]![0]!, v.S[1]![1]!]]);
    }
    S.push(Sl); dX.push(mx); dY.push(my);
  }
  if (L.kind === "leaf-stage") {
    const r0 = off(L, 0) + 2 * L.M, r1 = off(L, 1) + 2 * L.M, q = P[0]!, pc = thC(L, 0, L.M), [sp, cp] = sinCos(X[pc]!);
    put(r0, thC(L, 1, L.M), ONE); put(r0, pc, [-1, -1]);
    for (const [c, v] of dX[1]!) put(r0 + 1, c, v);
    for (const [c, v] of dX[0]!) put(r0 + 1, c, neg(v));
    put(r0 + 1, pc, sc(L.w, cp));
    for (const [c, v] of dY[1]!) put(r0 + 2, c, v);
    for (const [c, v] of dY[0]!) put(r0 + 2, c, neg(v));
    put(r0 + 2, pc, sc(L.w, sp));
    put(r1, alC(L, 0), ONE); put(r1, alC(L, 1), ONE); put(r1 + 1, beC(L, 0), ONE); put(r1 + 1, beC(L, 1), ONE);
    const rx = sub(sc(L.a[0], cp), sc(L.a[1], sp)), ry = add(sc(L.a[0], sp), sc(L.a[1], cp));
    let dp = mul(add(sc(L.fd[1], ry), sc(L.fd[0], rx)), q);
    for (let l = 0; l < 2; l++) {
      const y = L.yb[l]!;
      dp = add(dp, add(sc(-y, mul(cp, X[alC(L, l)]!)), sc(-y, mul(sp, X[beC(L, l)]!))));
      put(r1 + 2, alC(L, l), sc(-y, sp)); put(r1 + 2, beC(L, l), sc(y, cp)); put(r1 + 2, kaC(L, l, L.M), ONE);
    }
    put(r1 + 2, pc, dp);
  }
  return { rows, S };
}
const YF = (Y: readonly (readonly number[])[], F: readonly Iv[]): Iv[] => Y.map((row) => { let s = Z; row.forEach((y, c) => { s = add(s, sc(y, F[c]!)); }); return s; });
function CX(L: Lay, Y: readonly (readonly number[])[], rows: readonly Map<number, Iv>[], X: readonly Iv[], m: readonly number[]): Iv[] {
  const cols: { k: number; v: Iv }[][] = Array.from({ length: L.dim }, () => []);
  rows.forEach((r, k) => { for (const [c, v] of r) cols[c]!.push({ k, v }); });
  const dx = X.map((x, i) => sub(x, P0(m[i]!)));
  return Y.map((yr, r) => {
    let acc = Z;
    for (let c = 0; c < L.dim; c++) {
      let yj = Z;
      for (const e of cols[c]!) yj = add(yj, sc(yr[e.k]!, e.v));
      acc = add(acc, mul(sub(r === c ? ONE : Z, yj), dx[c]!));
    }
    return acc;
  });
}

// ---------------------------------------------------------------- a band, verified
interface SB { P: Iv[]; m: number[]; X: Iv[]; Y: number[][]; roughMid: Rb[][]; roughBox: Rb[][]; roughVar: Iv[][][][]; claims: any }
interface VB { b: SB; cx: Iv[]; S: Iv[][][][] }
class Refuse extends Error { constructor(readonly fault: ElasticaFault, detail: string) { super(detail); } }
const no = (f: ElasticaFault, d: string): never => { throw new Refuse(f, d); };
const isRb = (r: any): r is Rb => !!r && isIv(r.T) && isIv(r.K);
function verifyBand(L: Lay, b: any, nP: number, idx: number): VB {
  if (!b || !isIvs(b.P, nP) || !Array.isArray(b.m) || b.m.length !== L.dim || !b.m.every(fin) || !isIvs(b.X, L.dim)) no("band", `band ${idx}: shape`);
  if (!Array.isArray(b.Y) || b.Y.length !== L.dim || !b.Y.every((r: unknown) => Array.isArray(r) && r.length === L.dim && r.every(fin))) no("band", `band ${idx}: Y`);
  for (const k of ["roughMid", "roughBox", "roughVar"]) if (!Array.isArray(b[k]) || b[k].length !== L.nl || !b[k].every((x: unknown) => Array.isArray(x) && x.length === L.M)) no("band", `band ${idx}: ${k}`);
  for (let i = 0; i < L.dim; i++) if (!(b.X[i][0] <= b.m[i] && b.m[i] <= b.X[i][1])) no("band", `band ${idx}: m outside X at ${i}`);
  const h = 1 / L.M, mI = (b.m as number[]).map(P0);
  for (let l = 0; l < L.nl; l++) {
    const [alm, bem] = ld(L, mI, b.P, l), [alx, bex] = ld(L, b.X, b.P, l);
    for (let i = 0; i < L.M; i++) {
      const rm = b.roughMid[l][i], rb = b.roughBox[l][i], W = b.roughVar[l][i];
      if (!isRb(rm) || !isRb(rb) || !Array.isArray(W) || W.length !== 2 || !W.every((r: unknown) => isIvs(r, L.D))) no("band", `band ${idx}: rough shapes`);
      if (!picardStateOk(val(mI, thC(L, l, i)), val(mI, kaC(L, l, i)), alm, bem, h, rm)) no("picard", `band ${idx} leaf ${l} segment ${i}: rough box at m`);
      if (!picardStateOk(val(b.X, thC(L, l, i)), val(b.X, kaC(L, l, i)), alx, bex, h, rb)) no("picard", `band ${idx} leaf ${l} segment ${i}: rough box at X`);
      if (!picardVarOk(rb.T, alx, bex, h, L.D, W)) no("picard", `band ${idx} leaf ${l} segment ${i}: rough variational box`);
    }
  }
  const yf = YF(b.Y, Fsys(L, mI, b.P, b.roughMid));
  const J = Jsys(L, b.X, b.P, b.roughBox, b.roughVar);
  const cx = CX(L, b.Y, J.rows, b.X, b.m);
  for (let r = 0; r < L.dim; r++) if (!inner(add(sub(P0(b.m[r]), yf[r]!), cx[r]!), b.X[r])) no("krawczyk", `band ${idx}: K(X) not inside X at ${r}`);
  return { b, cx, S: J.S };
}
function Kat(L: Lay, v: VB, Q: readonly Iv[]): Iv[] {
  const yf = YF(v.b.Y, Fsys(L, v.b.m.map(P0), Q, v.b.roughMid));
  return v.b.X.map((x, r) => { const k = add(sub(P0(v.b.m[r]!), yf[r]!), v.cx[r]!); const g: Iv = [Math.max(k[0], x[0]), Math.min(k[1], x[1])]; return g[0] <= g[1] ? g : k; });
}
function link(L: Lay, a: VB, b: VB): boolean {
  const face = a.b.P.map((p, i): Iv => [Math.max(p[0], b.b.P[i]![0]), Math.min(p[1], b.b.P[i]![1])]);
  if (face.some((f) => f[0] > f[1])) return true;
  const within = (x: readonly Iv[], y: readonly Iv[]) => x.every((v, i) => holds(y[i]!, v));
  return within(Kat(L, a, face), b.b.X) || within(Kat(L, b, face), a.b.X);
}
function tip(L: Lay, X: readonly Iv[], P: readonly Iv[], rb: readonly (readonly Rb[])[], l: number) {
  const [al, be] = ld(L, X, P, l);
  let x = Z, y = Z;
  for (let i = 0; i < L.M; i++) { const f = flow(val(X, thC(L, l, i)), val(X, kaC(L, l, i)), al, be, 1 / L.M, L.n, rb[l]![i]!); x = add(x, f.dx); y = add(y, f.dy); }
  return { x, y };
}
function peakHighC(L: Lay, b: SB, l: number) {
  const [al, be] = ld(L, b.X, b.P, l);
  let hi = 0;
  for (let i = 0; i < L.M; i++) hi = Math.max(hi, magC(kappaRange(val(b.X, thC(L, l, i)), val(b.X, kaC(L, l, i)), al, be, 1 / L.M, L.n, b.roughBox[l]![i]!)));
  return hi;
}
function jac(L: Lay, v: VB, l: number) {
  let a = Z, ap = ONE, pos = true, crossed = false;
  for (let i = 0; i < L.M; i++) {
    const W = v.b.roughVar[l]![i]!;
    if (i === 0) { if (!(W[1]![1]![0] > 0)) pos = false; } else if (!(add(mul(W[0]![0]!, a), mul(W[0]![1]!, ap))[0] > 0)) pos = false;
    const S = v.S[l]![i]!;
    [a, ap] = [add(mul(S[0]![0]!, a), mul(S[0]![1]!, ap)), add(mul(S[1]![0]!, a), mul(S[1]![1]!, ap))];
    if (a[1] < 0) crossed = true;
  }
  return { pos, crossed, v1: a, vp1: ap };
}
const hullC = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const rowKey = (r: any) => JSON.stringify([r?.id, r?.status, r?.value, r?.limit, r?.unit]);
const sameRows = (a: unknown, b: unknown) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((r, i) => rowKey(r) === rowKey(b[i]));

// ---------------------------------------------------------------- the cantilever
const SLENDER = 20, RATIO = 100, EXT = 1e-3;
function cantGate(p: any): { code: string | null; alpha: Iv; beta: Iv } {
  const L = p?.beam?.L, t = p?.beam?.t, b = p?.beam?.b, E = p?.beam?.E, ld_ = p?.load;
  if (!fin(L) || !isIv(t) || !isIv(b) || !isIv(E) || !ld_ || !(t[0] > 0 && b[0] > 0 && E[0] > 0 && L > 0)) no("problem", "beam");
  const slender = div(P0(L), t);
  let alpha: Iv, beta: Iv;
  if (ld_.kind === "ratio") { if (!isIv(ld_.alpha) || !isIv(ld_.beta)) no("problem", "load"); alpha = ld_.alpha; beta = ld_.beta; }
  else if (ld_.kind === "force") {
    if (!isIv(ld_.Fy) || !isIv(ld_.P)) no("problem", "load");
    const den = mul(mul(E, b), mul(t, sq(t))), k = sc(12, sq(P0(L)));
    alpha = div(mul(k, ld_.Fy), den); beta = div(mul(k, ld_.P), den);
  } else return no("problem", "load kind");
  if (ld_.follower) return { code: "follower-load-not-modelled", alpha, beta };
  if (p.ends?.base !== "clamped" || p.ends?.tip !== "free") return { code: "model-out-of-range", alpha, beta };
  if (!(slender[0] >= SLENDER) || !(magC(alpha) <= RATIO && magC(beta) <= RATIO)) return { code: "model-out-of-range", alpha, beta };
  if (!(div(P0(magC(beta)), sc(12, sq(slender)))[1] <= EXT)) return { code: "model-out-of-range", alpha, beta };
  return { code: null, alpha, beta };
}
function checkTree(t: any, box: Iv[], bands: readonly any[], seen: Set<number>, depth: number): void {
  if (!t || typeof t !== "object" || depth > 40) no("tiling", "tree shape");
  if ("leaf" in t) {
    const i = t.leaf;
    if (!Number.isInteger(i) || i < 0 || i >= bands.length || seen.has(i)) no("tiling", `leaf ${i}`);
    seen.add(i);
    const P = bands[i]?.P;
    if (!isIvs(P, box.length) || !P.every((p: Iv, k: number) => p[0] === box[k]![0] && p[1] === box[k]![1])) no("tiling", `band ${i} is not its tree cell`);
    return;
  }
  const ax = t.axis, at = t.at;
  if (!Number.isInteger(ax) || ax < 0 || ax >= box.length || !fin(at) || !(at > box[ax]![0] && at < box[ax]![1])) no("tiling", "split");
  checkTree(t.lo, box.map((x, k): Iv => (k === ax ? [x[0], at] : x)), bands, seen, depth + 1);
  checkTree(t.hi, box.map((x, k): Iv => (k === ax ? [at, x[1]] : x)), bands, seen, depth + 1);
}
function cantClaims(ok: boolean, alpha: Iv, beta: Iv, bc: readonly any[]) {
  if (!ok || !bc.length) return { status: "not_proven", tipAngle: Z, tipX: Z, tipY: Z, peak: { lower: 0, upper: 0, band: -1, node: -1 }, rows: [{ id: "stability", status: "not_proven", value: Z, limit: 0, unit: "ratio" }], alpha, beta };
  let ta: Iv = bc[0].tipAngle, tx: Iv = bc[0].tipX, ty: Iv = bc[0].tipY, vp: Iv = bc[0].stab.vp1, lower = Infinity, upper = 0, band = -1, node = -1;
  bc.forEach((c, i) => {
    ta = hullC(ta, c.tipAngle); tx = hullC(tx, c.tipX); ty = hullC(ty, c.tipY); vp = hullC(vp, c.stab.vp1);
    if (c.kLo.v < lower) { lower = c.kLo.v; band = i; node = c.kLo.node; }
    upper = Math.max(upper, c.kHi);
  });
  const v = bc.map((c) => c.stab.verdict);
  const st = v.some((x) => x === "unstable") ? "short" : v.every((x) => x === "stable") ? "met" : "not_proven";
  return { status: "certified", tipAngle: ta, tipX: tx, tipY: ty, peak: { lower, upper, band, node }, rows: [{ id: "stability", status: st, value: vp, limit: 0, unit: "ratio" }], alpha, beta };
}
function checkCantilever(w: any): ElasticaCheck {
  const p = w.problem, g = cantGate(p), pr = w.proof, c = w.claims;
  if (!pr || !Number.isInteger(pr.M) || pr.M < 2 || pr.M > 128 || (pr.M & (pr.M - 1)) !== 0 || !Number.isInteger(pr.order) || pr.order < 1 || pr.order > 30 || !Array.isArray(pr.bands)) no("schema", "proof");
  if (!c || !isIv(c.alpha) || !isIv(c.beta) || !holds(c.alpha, g.alpha) || !holds(c.beta, g.beta)) no("claims", "stated load ratios do not hold the declared loads");
  if (g.code) {
    if (c.status !== "not_proven" || typeof c.reason !== "string" || !c.reason.startsWith(g.code) || pr.bands.length) no("gate", `the problem is out of the model's range (${g.code}) and must answer not_proven`);
  }
  const L: Lay = { kind: "cantilever", M: pr.M, n: pr.order, D: 2, nl: 1, ls: 2 * pr.M, dim: 2 * pr.M, w: 0, yb: [0, 0], a: [0, 0], fd: [0, 0] };
  const ok = c.status === "certified";
  if (ok) {
    if (!isIvs(pr.root, 2) || !holds(pr.root[0], g.alpha) || !holds(pr.root[1], g.beta)) no("tiling", "the root box does not hold the declared loads");
    if (!pr.bands.length) no("tiling", "no bands");
    const seen = new Set<number>();
    checkTree(pr.tree, pr.root, pr.bands, seen, 0);
    if (seen.size !== pr.bands.length) no("tiling", "a band is not in the tree");
  } else if (pr.bands.length) no("claims", "not_proven with bands");
  const vb = pr.bands.map((b: any, i: number) => verifyBand(L, b, 2, i)) as VB[];
  for (let a = 0; a < vb.length; a++) for (let b = a + 1; b < vb.length; b++) if (!link(L, vb[a]!, vb[b]!)) no("link", `bands ${a} and ${b} touch but are not shown to hold one root`);
  vb.forEach((v, i) => {
    const s = v.b.claims, M = L.M;
    if (!s || !isIv(s.tipAngle) || !isIv(s.tipX) || !isIv(s.tipY) || !s.kLo || !fin(s.kLo.v) || !Number.isInteger(s.kLo.node) || !fin(s.kHi) || !s.stab) no("claims", `band ${i}: shape`);
    if (!holds(s.tipAngle, v.b.X[thC(L, 0, M)]!)) no("claims", `band ${i}: tip angle`);
    const tp = tip(L, v.b.X, v.b.P, v.b.roughBox, 0);
    if (!holds(s.tipX, tp.x) || !holds(s.tipY, tp.y)) no("claims", `band ${i}: tip position`);
    if (!(s.kLo.node >= 0 && s.kLo.node <= M && migC(val(v.b.X, kaC(L, 0, s.kLo.node))) >= s.kLo.v)) no("claims", `band ${i}: peak lower bound`);
    if (!(s.kHi >= peakHighC(L, v.b, 0))) no("claims", `band ${i}: peak upper bound`);
    const j = jac(L, v, 0), own = j.pos && j.vp1[0] > 0 ? "stable" : (j.pos && j.vp1[1] < 0) || j.crossed ? "unstable" : "open";
    if (!(s.stab.verdict === "open" || s.stab.verdict === own) || !isIv(s.stab.v1) || !isIv(s.stab.vp1) || !holds(s.stab.v1, j.v1) || !holds(s.stab.vp1, j.vp1)) no("claims", `band ${i}: stability`);
  });
  const own = cantClaims(ok, c.alpha, c.beta, pr.bands.map((b: any) => b.claims));
  if (own.status !== c.status || JSON.stringify([own.tipAngle, own.tipX, own.tipY, own.peak]) !== JSON.stringify([c.tipAngle, c.tipX, c.tipY, c.peak])) no("claims", "summary claims");
  if (!sameRows(own.rows, c.rows)) no("rows", "rows");
  return { ok: true, kind: "cantilever", bands: vb.length, status: own.rows.map((r) => r.status) };
}

// ---------------------------------------------------------------- the leaf stage
function stageLoadsC(p: any) {
  const lf = p?.leaf;
  if (!lf || !fin(lf.L) || !isIv(lf.t) || !isIv(lf.b) || !isIv(lf.E) || !p.force || !isIv(p.force.F) || !isIv(p.reversibleLimit)) no("problem", "leaf stage");
  const nums = [p.separation, p.stroke, p.straightTol, p.returnTol, ...(p.loadAt ?? []), ...(p.pen ?? []), ...(p.force.dir ?? []), ...(p.ruler ?? [])];
  if (nums.length !== 12 || !nums.every(fin)) no("problem", "a declared number");
  const L2 = sq(P0(lf.L));
  const c = (F: number, E: number, b: number, t: number) => div(sc(12, mul(P0(F), L2)), mul(mul(P0(E), P0(b)), mul(P0(t), sq(P0(t)))));
  return { cLo: c(p.force.F[0], lf.E[1], lf.b[1], lf.t[1]), cHi: c(p.force.F[1], lf.E[0], lf.b[0], lf.t[0]), slender: div(P0(lf.L), lf.t as Iv) };
}
function stageGateC(p: any, r: { cHi: Iv; slender: Iv }): string | null {
  if (!(p.leaf.L > 0 && p.separation > 0 && p.leaf.t[0] > 0 && p.leaf.b[0] > 0 && p.leaf.E[0] > 0 && p.force.F[0] >= 0)) return "bad-input";
  if (!(Math.abs(p.ruler[0]) + Math.abs(p.ruler[1]) > 0)) return "bad-input";
  if (!(r.slender[0] >= SLENDER)) return "model-out-of-range";
  if (!(r.cHi[1] * (Math.abs(p.force.dir[0]) + Math.abs(p.force.dir[1])) <= RATIO)) return "model-out-of-range";
  return null;
}
function edgesC(lo: number, hi: number, S: number): number[] { const e = [lo]; for (let j = 1; j < S; j++) e.push(Math.min(hi, Math.max(e[j - 1]!, lo + ((hi - lo) * j) / S))); e.push(hi); return e; }
function stageRowsC(p: any, cLo: Iv, cHi: Iv, to: number, bands: readonly any[]) {
  const subs = bands.flatMap((b) => b.subs as any[]), whole = to === cHi[1] && bands.length > 0;
  let sLo = 0, sHi = 0, eLo = 0, eHi = 0, dHi = 0, mLo = Infinity, mHi = Infinity;
  for (const s of subs) { sLo = Math.max(sLo, s.stroke[0]); sHi = Math.max(sHi, s.stroke[1]); eLo = Math.max(eLo, migC(s.e)); eHi = Math.max(eHi, magC(s.e)); dHi = Math.max(dHi, s.d[1]); }
  for (const b of bands) { mLo = Math.min(mLo, b.stab.margin[0]); mHi = Math.min(mHi, b.stab.margin[1]); }
  if (!bands.length) { mLo = 0; mHi = 0; }
  const reach = subs.some((s) => s.q[1] <= cLo[0] && s.stroke[0] >= p.stroke) ? "met" : whole && subs.every((s) => s.stroke[1] < p.stroke) ? "short" : "not_proven";
  const straight = subs.some((s) => s.q[1] <= cLo[0] && migC(s.e) > p.straightTol) ? "short" : whole && subs.every((s) => magC(s.e) <= p.straightTol) ? "met" : "not_proven";
  const stable = whole && bands.every((b) => b.stab.verdict === "stable");
  const back = whole && stable && bands[0].home === true && p.returnTol >= 0;
  return [
    { id: "trace-reach", status: reach, value: [sLo, sHi], limit: p.stroke, unit: "mm" },
    { id: "trace-straightness", status: straight, value: [eLo, eHi], limit: p.straightTol, unit: "um" },
    { id: "return-home", status: back ? "met" : "not_proven", value: back ? [0, 0] : [0, dHi], limit: p.returnTol, unit: "um" },
    { id: "stability", status: stable ? "met" : "not_proven", value: [mLo, mHi], limit: 0, unit: "ratio" },
  ];
}
function checkStage(w: any): ElasticaCheck {
  const p = w.problem, r = stageLoadsC(p), pr = w.proof, c = w.claims, code = stageGateC(p, r);
  if (!pr || !Number.isInteger(pr.M) || pr.M < 2 || pr.M > 128 || (pr.M & (pr.M - 1)) !== 0 || !Number.isInteger(pr.order) || pr.order < 1 || pr.order > 30
    || !Number.isInteger(pr.sub) || pr.sub < 1 || pr.sub > 256 || !Array.isArray(pr.bands) || !isIv(pr.cLo) || !isIv(pr.cHi)) no("schema", "proof");
  if (!holds(pr.cLo, r.cLo) || !holds(pr.cHi, r.cHi)) no("tiling", "the stored load extremes do not hold the declared ones");
  if (!c || !fin(c.certifiedTo) || typeof c.stop !== "string") no("claims", "shape");
  if (code) { if (!c.stop.startsWith(code) || pr.bands.length || c.certifiedTo !== 0) no("gate", `the problem is out of the model's range (${code})`); }
  const Lmm = p.leaf.L, w_ = p.separation / Lmm;
  const L: Lay = { kind: "leaf-stage", M: pr.M, n: pr.order, D: 4, nl: 2, ls: 2 * pr.M + 3, dim: 2 * (2 * pr.M + 3), w: w_, yb: [-w_ / 2, w_ / 2], a: [p.loadAt[0] / Lmm, p.loadAt[1] / Lmm], fd: [p.force.dir[0], p.force.dir[1]] };
  // tiling: from 0, contiguous, to certifiedTo; the end is the root's or a stated stop.
  let at = 0;
  pr.bands.forEach((b: any, i: number) => { if (!isIvs(b?.P, 1) || b.P[0][0] !== at || !(b.P[0][1] > at)) no("tiling", `band ${i} does not start where the last stopped`); at = b.P[0][1]; });
  if (at !== c.certifiedTo || !(at <= pr.cHi[1])) no("tiling", "certifiedTo");
  if ((at === pr.cHi[1] && pr.bands.length > 0) !== (c.stop === "")) no("claims", "a stop reason exactly when the path ends early");
  const vb = pr.bands.map((b: any, i: number) => verifyBand(L, b, 1, i)) as VB[];
  for (let i = 1; i < vb.length; i++) if (!link(L, vb[i - 1]!, vb[i]!)) no("link", `bands ${i - 1} and ${i} are not shown to hold one root`);
  const rl = sqrtC(add(sq(P0(p.ruler[0])), sq(P0(p.ruler[1])))), rx = div(P0(p.ruler[0]), rl), ry = div(P0(p.ruler[1]), rl);
  const px = p.pen[0] / Lmm, py = p.pen[1] / Lmm, y0 = L.yb[0], coef = div(mul(p.leaf.E as Iv, p.leaf.t as Iv), P0(2 * Lmm));
  vb.forEach((v, i) => {
    const s = v.b.claims, M = L.M;
    if (!s || !Array.isArray(s.subs) || s.subs.length !== pr.sub || !Array.isArray(s.kLo) || !Array.isArray(s.kHi) || !s.stab || !fin(s.ratio) || !fin(s.beta)) no("claims", `band ${i}: shape`);
    const ed = edgesC(v.b.P[0]![0], v.b.P[0]![1], pr.sub);
    s.subs.forEach((u: any, j: number) => {
      if (!u || !isIv(u.q) || u.q[0] !== ed[j] || u.q[1] !== ed[j + 1]) no("claims", `band ${i} piece ${j}: edges`);
      const K = Kat(L, v, [u.q]), t = tip(L, K, [u.q], v.b.roughBox, 0), phi = K[thC(L, 0, M)]!, [sp, cp] = sinCos(phi), omc = sub(ONE, cp);
      const ux = add(sub(t.x, ONE), sc(y0, sp)), uy = add(t.y, sc(y0, omc));
      const dx = sub(sub(ux, sc(px, omc)), sc(py, sp)), dy = sub(add(uy, sc(px, sp)), sc(py, omc));
      const st = sc(Lmm, add(mul(dx, rx), mul(dy, ry))), e = sc(1000 * Lmm, sub(mul(dx, ry), mul(dy, rx))), d = sc(1000 * Lmm, sqrtC(add(sq(dx), sq(dy))));
      if (!isIv(u.stroke) || !holds(u.stroke, st) || !isIv(u.e) || !holds(u.e, e) || !isIv(u.ux) || !holds(u.ux, sc(1000 * Lmm, ux)) || !isIv(u.d) || !holds(u.d, d) || !isIv(u.phi) || !holds(u.phi, phi)
        || !Array.isArray(u.k0) || !isIv(u.k0[0]) || !isIv(u.k0[1]) || !holds(u.k0[0], K[kaC(L, 0, 0)]!) || !holds(u.k0[1], K[kaC(L, 1, 0)]!)) no("claims", `band ${i} piece ${j}: pose`);
    });
    for (let l = 0; l < 2; l++) {
      const lo = s.kLo[l];
      if (!lo || !fin(lo.v) || !Number.isInteger(lo.node) || lo.node < 0 || lo.node > M || migC(val(v.b.X, kaC(L, l, lo.node))) < lo.v) no("claims", `band ${i}: peak lower bound`);
      if (!fin(s.kHi[l]) || !(s.kHi[l] >= peakHighC(L, v.b, l))) no("claims", `band ${i}: peak upper bound`);
      if (!(s.ratio >= magC(v.b.X[alC(L, l)]!) && s.ratio >= magC(v.b.X[beC(L, l)]!) && s.beta >= magC(v.b.X[beC(L, l)]!))) no("claims", `band ${i}: load ratios`);
    }
    // model range on the stored claims: peak stress under the reversible limit, ratios, axial strain.
    if (!(mul(coef, [0, Math.max(s.kHi[0], s.kHi[1])])[1] <= p.reversibleLimit[0]) || !(s.ratio <= RATIO) || !(div(P0(s.beta), sc(12, sq(r.slender)))[1] <= EXT)) no("gate", `band ${i} is outside the model's range`);
    const j0 = jac(L, v, 0), j1 = jac(L, v, 1), X = v.b.X, phi = X[thC(L, 0, M)]!, [sp, cp] = sinCos(phi), q = v.b.P[0]!;
    const rax = sub(sc(L.a[0], cp), sc(L.a[1], sp)), ray = add(sc(L.a[0], sp), sc(L.a[1], cp));
    let G = mul(q, add(sc(L.fd[0], rax), sc(L.fd[1], ray)));
    for (let l = 0; l < 2; l++) G = sub(G, sc(L.yb[l]!, add(mul(X[beC(L, l)]!, sp), mul(X[alC(L, l)]!, cp))));
    if (s.stab.verdict === "stable") {
      if (!(j0.pos && j1.pos && j0.v1[0] > 0 && j1.v1[0] > 0)) no("claims", `band ${i}: stability (Jacobi field)`);
      const m = add(add(div(j0.vp1, j0.v1), div(j1.vp1, j1.v1)), G);
      if (!(m[0] > 0) || !isIv(s.stab.margin) || !holds(s.stab.margin, m)) no("claims", `band ${i}: stability margin`);
    } else if (s.stab.verdict !== "open" || !isIv(s.stab.margin)) no("claims", `band ${i}: stability`);
    if (s.home === true && !(v.b.P[0]![0] === 0 && X.every((x) => x[0] <= 0 && 0 <= x[1]))) no("claims", `band ${i}: home`);
  });
  const bc = pr.bands.map((b: any) => b.claims);
  if (!sameRows(stageRowsC(p, pr.cLo, pr.cHi, c.certifiedTo, bc), c.rows)) no("rows", "rows");
  const subs = bc.flatMap((b: any) => b.subs as any[]);
  let pose = { stroke: Z, ux: Z, phi: Z };
  if (subs.length) { pose = { stroke: subs[0].stroke, ux: subs[0].ux, phi: subs[0].phi }; for (const s of subs) pose = { stroke: hullC(pose.stroke, s.stroke), ux: hullC(pose.ux, s.ux), phi: hullC(pose.phi, s.phi) }; }
  if (JSON.stringify(pose) !== JSON.stringify(c.pose)) no("claims", "pose");
  return { ok: true, kind: "leaf-stage", bands: vb.length, status: (c.rows as any[]).map((x) => x.status) };
}

/** Check a `mutiny.elastica/1` witness (cantilever or leaf stage). Never throws. */
export function checkElasticaWitness(input: unknown): ElasticaCheck {
  try {
    const w = input as any;
    if (!w || typeof w !== "object" || w.schema !== "mutiny.elastica/1" || (w.kind !== "cantilever" && w.kind !== "leaf-stage") || w.problem?.kind !== w.kind
      || !Array.isArray(w.assumes) || typeof w.digest !== "string" || typeof w.storedDigest !== "string") return { ok: false, fault: "schema", detail: "not a mutiny.elastica/1 witness" };
    const { digest, storedDigest, ...body } = w;
    const { proof, ...declared } = body;
    void proof;
    if (elasticaSha(declared) !== digest) return { ok: false, fault: "digest", detail: "digest does not match the declared view" };
    if (elasticaSha(body) !== storedDigest) return { ok: false, fault: "digest", detail: "storedDigest does not match the witness as written" };
    return w.kind === "cantilever" ? checkCantilever(w) : checkStage(w);
  } catch (e) {
    if (e instanceof Refuse) return { ok: false, fault: e.fault, detail: e.message };
    return { ok: false, fault: "schema", detail: `malformed: ${(e as Error).message}` };
  }
}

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
export const elasticaSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
