// SPDX-License-Identifier: Apache-2.0
/**
 * M356 · zero-import finite-tooth verifier. Mandatory companions: the R25
 * zero-import energy reduction and mutiny.spatial/3 graph reader (readWave).
 *
 * Declared two-land travelling-crown law, not shell theory. Unroll R=16 mm,
 * x=Rθ, y radial deviation; v=x+3y/4. This is a bijection modulo one
 * circumference; it preserves intersection, NOT Euclidean distance. The
 * declared metric is the developed x,y chart; v=constant has unit normal
 * (4/5,3/5). Two separate 0.8 mm axial lands with a 0.2 mm gap.
 *
 * C=66 fixed pitches P=32π/C, F=64 flex; τ=P/32, T=generator in P,
 * Q=unloaded carrier angle in τ. For flex i and nearest apex n:
 *   33 d = 33 i + Q - 32 T - 1056 n,   |d|≤16 (in material pitches).
 *   u(d)=a+b cos(2πd/32); base y=u−.45. Both lands sit at
 *   v/τ=33i+Q−D(d)+min(c,0)/(.8τ), where D is odd, linear through
 *   (0,0),(2,2),(16,0). c=.6(a+b−gap)+.8z is the R25 normal closure.
 *   Before compression the drive face has advance c/.8; positive closure
 *   is taken up by the flank. Height & pitch correction are prescribed
 *   shape modes, not presumed contact or input-output synchronization.
 *
 * Drive (z_axial=+.1..+.9): flex v relative to its face in [−.16,0],
 * y to .25+b/4·(1−min(|d|,2)); rigid at kP+[0,.16], y=.25..8/10.
 * Heel (z_axial=−.9..−.1): each v ±.16; flex top u, rigid y=.2..8/10.
 * Inactive strip guides are free of reaction. Working flank stiffness per
 * mm radial overlap is 4kt/b, so the stored energy for a touching strip
 * is kt·[c]+²·(1−|d|)/2. The reader checks the weights sum to 1 at BOTH
 * ends, hence identically on the whole cell. Per apex the sum is exactly
 * the R25 pad energy, including derivatives w.r.t. a,b,z. Opposite torque
 * contributions add; the shaft spring carries the remaining torque.
 *
 * On a loaded face |d|≤1, 33i+Q−d=32k. Solve WITH the phase equation:
 * d=k−T−33n. This determines Q, not the other way around. The verifier
 * below substitutes the proposed Q in the original two equations for all
 * 64 indices, checks membership, sign, handoff and mesh registration over
 * affine cells. Closure coefficient d(33i+Q−d)/dQ=32/33 is nonzero.
 * Branch: forward quasi-static continuation from registered i=k=0.
 */
type Band = readonly [number, number];
type Pair = readonly [number, number];
type Load = {
  meanMm: Band; ovalMm: Band; normalEachN: Band; shaftMm: Band; flank: "loaded" | "free";
};
export interface WaveCell {
  j: number;
  /** Endpoint carrier coordinates in τ. Integer pitch boundaries are exact. */
  q: [number, number];
  /** Apex A outgoing/incoming, apex B outgoing/incoming; zero-based IDs. */
  pairs: Pair[];
  /** Extra zero-length kisses at left and right, respectively, per apex. */
  tips: Pair[];
  /** Endpoint factors of the peak force; interpolate factors, not bounds. */
  weights: Pair[];
}
export interface WaveAnswer {
  status: "met" | "short" | "not proven"; stop: string | null;
  verifiedDeg: 0 | 360;
  ratio: number | null; outputDeg: number | null;
  peakN: Band | null; heelGapMm: Band | null; heel2GapMm: Band | null;
  crestOverlapMm: Band | null; faceAdvanceMm: Band | null;
  toothTorqueEachApexNmm: Band | null; shaftTorqueNmm: Band | null;
  failure: { atDeg: 0; pair: Pair; kind: "heel" | "unloaded" | "cap" } | null;
  cells: WaveCell[];
}
const up = (x: number) => x + (Math.abs(x) * Number.EPSILON + Number.MIN_VALUE);
const out = (lo: number, hi: number): Band => [-up(-lo), up(hi)];
const add = (x: Band, y: Band) => out(x[0] + y[0], x[1] + y[1]);
const sub = (x: Band, y: Band) => out(x[0] - y[1], x[1] - y[0]);
function mul(x: Band, y: Band): Band {
  const v = [x[0]*y[0], x[0]*y[1], x[1]*y[0], x[1]*y[1]];
  return out(Math.min(...v), Math.max(...v));
}
const scale = (n: number, x: Band) => mul([n,n], x);
export function landBounds(l: Load, gap: number, shaft: Band) {
  const crest = add(l.meanMm, l.ovalMm);
  const advance = add(scale(.75, sub(crest, [gap,gap])), l.shaftMm);
  // cos π/8 = sqrt(2+sqrt(2))/2. Rational enclosure by squaring:
  // (4·.92387²−2)² < 2 < (4·.92389²−2)² with both inner bases positive.
  const heel2 = add(l.meanMm, mul(l.ovalMm,[.92387,.92389]));
  const heel = out(.2,.2);
  const height = scale(.25, l.ovalMm);
  const shift = Math.min(0,advance[0]);
  // Bound u at ALL teeth with −1≤cos≤1. Uniform chart guards also ensure
  // positive material thickness, positive radial coordinate and valid G2
  // proxies below. Reject extreme solved specimens rather than extrapolate.
  const inChart = l.ovalMm[0] > 0 && l.ovalMm[1] < .4 &&
    sub(l.meanMm,l.ovalMm)[0] > -.4 && crest[1] < .4 && shift > -.18 &&
    (l.flank === "loaded" ? advance[0] > 0 : advance[1] < 0);
  return {
    inChart, crest, heel2, heelGapMm: sub(heel,crest), heel2GapMm: sub(heel,heel2),
    crestOverlapMm: height, faceAdvanceMm: advance,
    toothTorqueEachApexNmm: mul(out(64/5,64/5),l.normalEachN),
    shaftTorqueNmm: scale(16,mul(shaft,l.shaftMm)),
  };
}
type Bounds = ReturnType<typeof landBounds>;
/** Quotient G2 questions in the common (v,y,z_axial) chart, in metres.
 * |δ|≤P/2 (piecewise affine with extremum at ±16), P∈(1.523,1.524).
 * Even with the .18 free-branch shift and .16 half-land, |v−kP|<1.11.
 * Rigid neighbours begin beyond ±1.36; still farther teeth are separated
 * by translation in the same direction. Axial lands never cross. For the
 * same slot, the free flank for r=|d|>1 has exact gap b/4·min(r−1,1).
 * Stretch y about .25 by 1/min(r−1,1) and clip to [−.9,.8] (removed
 * tails cannot touch the other land). Top is now .25−b/4. This avoids ever
 * claiming a positive uniform margin as a tip approaches its zero kiss.
 * At r=1 a zero-area touch is explicitly in the event set when loaded.
 */
export function landQuestion(b: Bounds, loaded: boolean) {
  // Strictly inset common box when the off-window heel invades at T=0.
  // 1e−9 mm margin pays far more than conversion/centering roundoff for
  // |coordinate|<2 mm; no penetration inferred from an enclosing box.
  const hit = loaded && b.heel2GapMm[1] < -1e-7;
  function box(id: string, v: number, half: number, lo: number, hi: number, z: number, inner = false) {
    const e = inner ? -1e-9 : 1e-9;
    return { id, frame: -1, envelopeOnly: !inner, shape: { kind: "box" as const,
      center: [v/1000,(lo+hi)/2000,z/1000] as const,
      half: [(half+e)/1000,(hi-lo+2*e)/2000,((z === 0 ? 1 : .4)+e)/1000] as const } };
  }
  const bodies = hit ? [
    box("flex heel 2",0,.16,.2,b.heel2[0],-.5,true),
    box("fixed heel 2",0,.16,.2,.8,-.5,true),
  ] : [
    box("flex both lands",0,1.11,-.9,.4,0),
    box("previous fixed",-1.525,.165,.2,.8,0),
    box("next fixed",1.525,.165,.2,.8,0),
    box("flex heel",0,1.11,-.9,b.crest[1],-.5),
    box("fixed heel",0,.16,.2,.8,-.5),
    box("flex drive release chart",0,1.11,-.9,.25-b.crestOverlapMm[0],.5),
    box("fixed drive release chart",.08,.08,.25,.8,.5),
  ];
  const pairs: Pair[] = hit ? [[0,1]] : [[0,1],[0,2],[3,4],[5,6]];
  return { motion: { kind: "box" as const }, graph: {
    drivers: [{ id: "generator deg", range: hit ? [0,0] as const : [0,360] as const }],
    joints: [], seed: [], constraints: [], rows: [], bodies, pairs,
    excludeAdjacent: false, maxDepth: 0, maxLeaves: 1,
  } };
}
export function equalWire(a: unknown, b: unknown): boolean {
  if (!a || typeof a !== "object")
    return a !== undefined && a === b && (typeof a !== "number" || Number.isFinite(a));
  if (!b || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const k = Object.keys(a);
  if (Array.isArray(a) && (a.length !== (b as unknown[]).length || k.length !== a.length)) return false;
  return k.length === Object.keys(b).length && k.every(key => Object.hasOwn(b,key) &&
    equalWire((a as Record<string,unknown>)[key], (b as Record<string,unknown>)[key]));
}
const mod = (x: number, n: number) => ((x % n) + n) % n;
/** Independently recover all 64 tooth phases in every cell. No sampling:
 * endpoints determine the affine distance and pitch maps between knots.
 * k offsets −15..16 split exactly at every D, crown and apex switch. */
export function checkMesh(a: WaveAnswer) {
  if (!Array.isArray(a.cells) || a.cells.length !== 66) return false;
  let last = 0;
  let carry: Pair[] = [[0,0],[32,33]];
  for (let j = 0; j < 66; j++) {
    const cell = a.cells[j]!;
    if (!equalWire(Object.keys(cell).sort(), ["j","pairs","q","tips","weights"]) ||
        cell.j !== j || !Array.isArray(cell.q) || cell.q.length !== 2 || cell.q[0] !== last ||
        !Number.isSafeInteger(cell.q[1]) || Math.abs(cell.q[1]) > 2112) return false;
    const pairs: Pair[] = [], tips: Pair[] = [], weights: Pair[] = [];
    const seen = new Set<number>();
    const next: Pair[] = [];
    for (let n = 0; n <= 1; n++) {
      const stitched = [0,0];
      for (let h = -15; h <= 16; h++) {
        const i = j+32*n+h, k = j+33*n+h;
        const ids: Pair = [mod(i,64),mod(k,66)];
        seen.add(ids[0]);
        const endpoints: number[] = [];
        for (const e of [0,1]) {
          const carrier = 33*i+cell.q[e]!;
          const d = (carrier-32*(j+e)-1056*n)/33, r = Math.abs(d);
          if (d !== h-e || r > 16) return false;
          // Integer arithmetic scaled by 7 to make pitch proofs exact.
          const error7 = 7*(carrier-32*k) - (r <= 2 ? 7*d : Math.sign(d)*(16-r));
          if (Math.abs(error7) > 7*16 || (r <= 1 && error7 !== 0)) return false;
          endpoints.push(Math.max(0,1-r));
        }
        if (endpoints[0] || endpoints[1]) {
          pairs.push(ids);
          weights.push([endpoints[0]!,endpoints[1]!]);
          if (endpoints[0]) {
            if (!equalWire(ids,carry[n])) return false;
          } else next.push(ids);
          for (let e = 0; e <= 1; e++) stitched[e] = stitched[e]! + endpoints[e]!;
        } else if (h === -1 || h === 2) tips.push(ids);
      }
      if (!equalWire(stitched,[1,1])) return false;
    }
    if (seen.size !== 64 || !equalWire(pairs,cell.pairs) || !equalWire(weights,cell.weights) ||
        !equalWire(tips,cell.tips)) return false;
    carry = next;
    last = cell.q[1];
  }
  // Periodic permutation: fixed indices reset, each flex identity shifts 2.
  const output = 360*last/(66*32);
  return equalWire(carry,[[2,0],[34,33]]) && a.outputDeg === output &&
    a.ratio === 360/output && a.ratio === -64/(66-64);
}

/** Check a complete finite-mesh claim against the already verified R25
 * load and G2 summary. This is not an alternative to those native reads.
 * No fields here come from the proposal walk or the verdict reducer. */
export function checkFinite(
  a: WaveAnswer,
  f: { shaftNmm: Band; torqueNmm: Band; limitN: number; gapMm: number },
  equilibrium: { load: Load | null; stop: string | null },
  g2: "clear" | "blocked" | "not_proven" | null,
): boolean {
  const l = equilibrium.load;
  const b = l && landBounds(l,f.gapMm,f.shaftNmm);
  const inside = b?.inChart && g2 !== null;
  const hit = inside && g2 === "blocked" && b.heel2GapMm[1] < 0 && l?.flank === "loaded";
  const free = inside && g2 === "clear" && b.heelGapMm[0] > 0;
  const driving = free && l?.flank === "loaded";
  const empty = free && l?.flank === "free";
  const over = driving && l.normalEachN[0] > f.limitN;
  if (driving) {
    if (!checkMesh(a) || !(over || l.normalEachN[1] <= f.limitN)) return false;
    // The native equilibrium enforces equality; this redundant interval
    // test refuses disconnected torque bands before trusting the chart.
    const total = add(scale(2,b.toothTorqueEachApexNmm),b.shaftTorqueNmm);
    if (total[1] < f.torqueNmm[0] || total[0] > f.torqueNmm[1]) return false;
  }
  return equalWire({
    status: hit || empty || over ? "short" : driving ? "met" : "not proven",
    stop: !l ? equilibrium.stop : !inside ? "outside finite-land chart" :
      hit ? "heel interference" : !free ? "heel or land clearance unresolved" :
      empty ? "mesh unloaded" : over ? "tooth overload" : null,
    verifiedDeg: driving ? 360 : 0,
    peakN: driving ? l.normalEachN : null,
    heelGapMm: inside ? b.heelGapMm : null,
    heel2GapMm: inside ? b.heel2GapMm : null,
    faceAdvanceMm: inside ? b.faceAdvanceMm : null,
    crestOverlapMm: driving ? b.crestOverlapMm : null,
    toothTorqueEachApexNmm: driving ? b.toothTorqueEachApexNmm : null,
    shaftTorqueNmm: driving ? b.shaftTorqueNmm : null,
    failure: hit ? { atDeg: 0, pair: [2,2], kind: "heel" } :
      empty || over ? { atDeg: 0, pair: [0,0], kind: over ? "cap" : "unloaded" } : null,
    outputDeg: driving ? a.outputDeg : null, ratio: driving ? a.ratio : null,
    cells: driving ? a.cells : [],
  }, a);
}
