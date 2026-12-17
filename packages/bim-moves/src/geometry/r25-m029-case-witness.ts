// SPDX-License-Identifier: Apache-2.0
/** The Lock Bench №174: synthetic cartridge shells, not vendor internals.
 * Zero-import binding. The native graph reader independently checks all axes,
 * rows and separators; this module does not trust the solver's request. */
export interface LockKit {
  handing: "L" | "R";
  guard: boolean;
  insideSpring: boolean;
  outsideSpring: boolean;
  dog: "none" | "switch" | "fixed";
  stops: boolean;
  outsideCam: "none" | "release" | "switch" | "latch" | "bolt" | "combined" | "lockOnly";
  insideCam: "none" | "switch";
  thumbturn: "none" | "switch" | "bolt";
  deadbolt: boolean;
  link: boolean;
  indicator: boolean;
  /** Signed transverse offset of the latch cartridge in its fixed track. */
  fitOffsetMm: number;
}

export function lockKit(overrides: Partial<LockKit> = {}): LockKit {
  return {
    handing: "L", guard: true, insideSpring: true, outsideSpring: true, dog: "switch",
    stops: true, outsideCam: "combined", insideCam: "none", thumbturn: "bolt",
    deadbolt: true, link: true, indicator: true, fitOffsetMm: 0, ...overrides,
  };
}

const oneOf = (x: unknown, ...values: string[]) => typeof x === "string" && values.includes(x);
function validate(kit: LockKit): void {
  const keys = Object.keys(lockKit());
  if (!kit || Array.isArray(kit) || Object.keys(kit).length !== keys.length ||
    !keys.every(k => Object.hasOwn(kit, k)) || !oneOf(kit.handing, "L", "R") ||
    !oneOf(kit.dog, "none", "switch", "fixed") ||
    !oneOf(kit.outsideCam, "none", "release", "switch", "latch", "bolt", "combined", "lockOnly") ||
    !oneOf(kit.insideCam, "none", "switch") || !oneOf(kit.thumbturn, "none", "switch", "bolt") ||
    ![kit.insideSpring, kit.outsideSpring, kit.guard, kit.stops, kit.deadbolt, kit.indicator, kit.link]
      .every(v => typeof v === "boolean") ||
    !Number.isFinite(kit.fitOffsetMm) || Math.abs(kit.fitOffsetMm) > 10) throw Error("unsupported Lock Bench kit");
}

type Span = readonly [number, number];
type XYZ = readonly [number, number, number];
export interface LockPart {
  id: string;
  kind: "P" | "R" | "fixed";
  atMm: XYZ;
  halfMm: XYZ;
  range: Span;
}

/** +X retracts into the cassette, +Y runs up the face, Z separates the
 * cartridges. Each range is independent: checking their product contains
 * every correlated motion in the declared operating grammar. Degrees for
 * rotation about +Z, millimetres for translation. Reversing the bevel
 * changes the local contact law but not the outer occupied box. */
export function lockCaseParts(k: LockKit): LockPart[] {
  validate(k);
  const parts: LockPart[] = [];
  function slide(id: string, atMm: XYZ, halfMm: XYZ, travel: number) {
    parts.push({ id, kind: travel === 0 ? "fixed" : "P", atMm, halfMm, range: [0, travel] });
  }
  function rotor(id: string, atMm: XYZ, radius: number, range: Span) {
    parts.push({ id, kind: "R", atMm, halfMm: [radius, radius, 1.5], range });
  }
  slide("latch", [15, 48 + k.fitOffsetMm, 0], [25, 5, 5], 10);
  if (k.guard) slide("guard", [13, 30, 0], [17, 3, 2], 4);
  slide("yoke", [70, 48, 0], [8, 8, 2], 12);
  if (k.deadbolt) slide("deadbolt", [15, 128, 0], [27, 6, 2], 12);
  if (k.link) slide("link", [40, 86, -15], [3, 44, 1.5], 12);
  if (k.dog !== "none") slide("dog", [68, 62, 0], [2, 2, 1.5], k.dog === "fixed" ? 0 : 4);
  if (k.stops) slide("stops", [10, 85, 0], [14, 3, 2], 4);
  if (k.indicator) slide("indicator", [70, 140, 0], [4, 2, 1], 4);
  rotor("insideHub", [60, 60, 7], 18, [0, 60]);
  rotor("outsideHub", [60, 60, -7], 18, [0, 60]);
  if (k.outsideCam !== "none") rotor("outsideCam", [60, 100, -7], 16, [-90, 90]);
  if (k.insideCam !== "none") rotor("insideCam", [60, 100, 7], 16, [-90, 90]);
  if (k.thumbturn !== "none") rotor("thumbturn", [60, 100, 11], 16, [-90, 90]);
  // Stationary keep-outs include all coil travel, not an elastic wire model.
  slide("latchSpring", [57, 35, 0], [15, 2, 2], 0);
  if (k.insideSpring) slide("insideSpring", [60, 60, 11], [14, 14, 1.5], 0);
  if (k.outsideSpring) slide("outsideSpring", [60, 60, -11], [14, 14, 1.5], 0);
  return parts;
}

type Axis = 0 | 1 | 2;
type S = number | { d: number } | { lash: number } |
  { op: "point"; frame: number; point: XYZ; axis: Axis } |
  { op: "+" | "-" | "*" | "/"; a: S; b: S } | { op: "square"; a: S };
type Joint = { id: string; kind: LockPart["kind"]; parent: number; axis: Axis; at: XYZ; q: S[] };
type Body = { id: string; frame: number; envelopeOnly: boolean; shape:
  { kind: "box"; center: XYZ; half: XYZ } | { kind: "cylinder"; center: Span; radius: number; height: Span } };
type Reading = { id: string; relation: ">=" | "<=" | ">"; value: S; limit: number };
const add = (a: S, b: S): S => ({ op: "+", a, b });
const sub = (a: S, b: S): S => ({ op: "-", a, b });
const square = (a: S): S => ({ op: "square", a });
const metres = ([x,y,z]: XYZ): XYZ => [x / 1000, y / 1000, z / 1000];
const pointMm = (frame: number, axis: Axis, point: XYZ = [0,0,0]): S =>
  ({ op: "*", a: 1000, b: { op: "point", frame, point: metres(point), axis } });

/** One native graph box. All positions in G1/G2 are in metres, dimensions on
 * the drawing and slot readings in mm. Prefix is all-or-empty. No neighbouring
 * exemption: this is a carrier check, not solid geometry of contact fingers.
 * Two eccentric drive pins are explicit; other cross-layer transmission
 * ports are ideal constraints, not extra untested solids. */
export function lockCaseQuestion(k: LockKit) {
  const parts = lockCaseParts(k);
  const joints: Joint[] = [], bodies: Body[] = [], rows: Reading[] = [];
  const drivers: { id: string; range: Span }[] = [], lash: Span[] = [], pairs: [number, number][] = [];
  function band(span: Span): S {
    return { lash: lash.push(span) - 1 };
  }
  function wall(id: string, center: XYZ, half: XYZ) {
    bodies.push({ id, frame: -1, envelopeOnly: false, shape: { kind: "box", center: metres(center), half: metres(half) } });
  }
  // Clear interior 96 x 164 x 36, x=0 mouth. Four actual open slots cut in
  // the face. The fingers running back to x=30 are fixed guide cheeks.
  wall("back", [97.5,82,0], [1.5,82,18]);
  wall("top", [48,165.5,0], [48,1.5,18]);
  wall("bottom", [48,-1.5,0], [48,1.5,18]);
  wall("coverIn", [48,82,19], [48,82,1]);
  wall("coverOut", [48,82,-19], [48,82,1]);
  for (const [id, lo, hi] of [
    ["belowGuard",0,26], ["divider",34,38], ["belowLatch",38,42], ["aboveLatch",54,58], ["centre",58,81],
    ["belowBolt",89,121], ["aboveBolt",135,164],
  ] as const) wall(id, [13.5,(lo+hi)/2,0], [16.5,(hi-lo)/2,18]);
  for (const [low, high] of [[26,34],[42,54],[81,89],[121,135]] as const) {
    for (const side of [-1,1]) wall("lip:" + low + ":" + side, [-1.5,(low+high)/2,side*12], [1.5,(high-low)/2,6]);
  }

  for (const { id, atMm, halfMm, kind, range } of parts) {
    const q: S[] = [];
    if (kind !== "fixed") {
      // One optional 13th independent indicator stroke exceeds G1's 12-axis
      // search budget; quantify that full stroke directly as a box variable.
      const d = id === "indicator" ? band(range) : { d: drivers.push({ id, range }) - 1 };
      q.push(kind === "P" ? { op: "/", a: d, b: 1000 } : d);
    }
    const frame = joints.length;
    joints.push({ id, parent: -1, kind, axis: kind === "R" ? 2 : 0, at: metres(atMm), q });
    if (kind === "R") {
      // The exact swept set of a full cylindrical rotor about its own Z
      // centreline is the cylinder itself. Represent this invariant hull in
      // ground coordinates to avoid dependency blow-up in R1^-1 R2.
      bodies.push({ id, frame: -1, envelopeOnly: true, shape: {
        kind: "cylinder", center: [atMm[0]/1000, atMm[1]/1000], radius: halfMm[0]/1000,
        height: [(atMm[2]-halfMm[2])/1000,(atMm[2]+halfMm[2])/1000],
      } });
      // Circular running fit: for every independent bore location error
      // ±0.04 each way and all journal/bore specimens, e² < (R-r)².
      const room = sub(band([2.18,2.22]), band([1.98,2.02]));
      const error = (axis: 0|1) => sub(pointMm(frame,axis), add(atMm[axis], band([-.04,.04])));
      rows.push({ id: id+":radial-fit", value: room, relation: ">", limit: 0 });
      rows.push({ id: id+":journal-fit", value: sub(square(room), add(square(error(0)),square(error(1)))), relation: ">", limit: 0 });
      // The eccentric port stays in this carrier's projection; its Z-transfer
      // is a local law, not a claim of a swept pin through other layers.
      const eccentric = id.endsWith("Hub") ? 15 : 12;
      for (const axis of [0,1] as const) {
        const x = sub(pointMm(frame,axis,[0,-eccentric,0]), atMm[axis]);
        rows.push({ id: id+":port-"+axis, value: square(x), relation: "<=", limit: (halfMm[axis]-2)**2 });
      }
    } else {
      bodies.push({ id, frame, envelopeOnly: kind === "fixed" || id === "latch",
        shape: { kind: "box", center: [0,0,0], half: metres(halfMm) } });
    }
    // A fixed drawing slot, not a box fitted around the shifted cartridge.
    // Operational stops are checked in the contact readers. The G1 guide
    // requires at least 0.25 mm on each side throughout the full stroke.
    for (const axis of [0,1,2] as const) {
      const centre = pointMm(frame,axis), h = halfMm[axis];
      const datum = id === "latch" && axis === 1 ? 48 : atMm[axis];
      const pad = axis === 1 ? 1 : .5, travel = axis === 0 && kind === "P" ? range[1] : 0;
      const left = datum - h - pad, right = datum + h + pad + travel;
      rows.push({ id: id+":slot-"+axis+"-low", value: sub(sub(centre,h),left), relation: ">=", limit: .25 });
      rows.push({ id: id+":slot-"+axis+"-high", value: sub(right,add(centre,h)), relation: ">=", limit: .25 });
    }
    for (let other = 0; other < bodies.length-1; other++) pairs.push([other,bodies.length-1]);
  }
  // Through-layer drive pins on the actual rotating hub frames. Each spans
  // from its cartridge's inner face to within the yoke thickness. The only
  // exceptions are its parent rotor (one solid) and the working bearing pad
  // checked by the latch proof. The second pin, different Z, is NOT omitted.
  for (const hub of ["insideHub", "outsideHub"]) {
    const frame = joints.findIndex(j => j.id === hub);
    const pin = bodies.push({ id: hub+":pin", frame, envelopeOnly: false, shape: {
      kind: "cylinder", center: [0,-.015], radius: .002,
      height: hub === "insideHub" ? [-.00625,-.0015] : [.0015,.00625],
    } }) - 1;
    for (let i=0;i<pin;i++) {
      const id = bodies[i]!.id;
      if (id !== hub && id !== "yoke") pairs.push([i,pin]);
    }
    // Axial and transverse bearing windows. No pin can leave the face
    // through its upper or lower edge (centres must remain in [42,54]).
    const y = pointMm(frame,1,[0,-15,0]);
    rows.push({ id: hub+":pad-bottom", value:y, relation:">=", limit:42 });
    rows.push({ id: hub+":pad-top", value:y, relation:"<=", limit:54 });
  }
  // Only the nose bevel is an envelope. An inscribed solid shank occupies
  // x=[0,40] at rest. Intersecting this portion with either cheek gives
  // positive G2 evidence (envelope overlap alone never proves collision).
  // All other pairs already test the enclosing full latch hull.
  const heel = bodies.push({ id: "latchHeel", frame: joints.findIndex(j => j.id === "latch"),
    envelopeOnly: false, shape: { kind: "box", center: metres([5,0,0]), half: metres([20,5,4]) } })-1;
  for (const id of ["belowLatch","aboveLatch"]) pairs.push([bodies.findIndex(b => b.id === id),heel]);
  return { motion: { kind: "box" as const }, graph: {
    drivers, lash, joints, rows, constraints: [], seed: [], bodies, pairs,
    maxDepth: 0, maxLeaves: 1, excludeAdjacent: false,
  } };
}

/** Exact comparison, without JSON's NaN/null, sparse array or omitted-field
 * equivalences. Bound to a separately provided job (including all options). */
export function sameLockCase(a: unknown, b: unknown): boolean {
  if (typeof a === "number") return Number.isFinite(a) && a === b;
  if (a === null || typeof a === "string" || typeof a === "boolean") return a === b;
  if (typeof a !== "object" || !b || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (Array.isArray(a) && (a.length !== keys.length || a.length !== (b as unknown[]).length)) return false;
  return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) &&
    sameLockCase((a as Record<string,unknown>)[key], (b as Record<string,unknown>)[key]));
}

export function readLockCaseBinding(expected: LockKit, kit: unknown, question: unknown): boolean {
  try {
    return sameLockCase(expected,kit) && sameLockCase(lockCaseQuestion(expected),question);
  } catch { return false; }
}

/** Independent side check on the all-clear claim. Work in exact quarter-mm
 * ticks, rounding the latch offset to the ENTIRE admissible ±3 tick band.
 * No trig: a coaxial cylinder in any orientation about Z occupies the
 * same box. Bound the population and all 120 pair projections afresh, not
 * from graph pair indices, proof planes or a cached answer. */
export function lockCaseProjection(k: LockKit, grade: "met"|"short"|"not proven"): boolean {
  validate(k);
  // g=1-|offset| mm, minimum running allowance 1/4 mm. The interval
  // reader may abstain at the boundary but never report an interference.
  if (grade === "short") return Math.abs(k.fitOffsetMm) > .75;
  if (grade !== "met") return grade === "not proven";
  if (Math.abs(k.fitOffsetMm) > .75) return false;
  // Worst journal margin in hundredths of mm: 218-202=16, offset (4,4).
  if ((218-202)**2 <= 4**2+4**2) return false;
  type Box = readonly [Span,Span,Span];
  const extents = new Map<string,Box>();
  const overlaps = (box:Box, other:Box) => !box.some(([a,b],axis) => b < other[axis]![0] || a > other[axis]![1]);
  for (const part of lockCaseParts(k)) {
    const bound = (axis: Axis): Span => {
      const moving = axis === 0 && part.kind === "P";
      const reverse = part.id === "latch" && axis === 1;
      const c = reverse ? 192 : 4*part.atMm[axis];
      const r = 4*part.halfMm[axis] + (reverse ? 3 : 0);
      return [c-r,c+r+(moving ? 4*part.range[1] : 0)];
    };
    const box: Box = [bound(0),bound(1),bound(2)];
    const [[x0,x1],[y0,y1],[z0,z1]] = box;
    if (!box.flat().every(Number.isSafeInteger) || x1 >= 384 || y0 <= 0 || y1 >= 656 || z0 <= -72 || z1 >= 72)
      return false;
    if (x0 <= 120) {
      if (![[104,136],[168,216],[324,356],[484,540]].some(([lo,hi]) => y0 > lo! && y1 < hi!)) return false;
      if (x0 <= 0 && (z0 <= -24 || z1 >= 24)) return false;
    }
    for (const other of extents.values()) if (overlaps(box,other)) return false;
    extents.set(part.id,box);
  }
  // For 0..60 degrees, sin lies in [0,1], cos in [1/2,1].
  // With R15 and a 2 mm nose, the full pin hull is within X=58..77,
  // Y=43..54.5. Z slices are exact and do not touch one another.
  for (const hub of ["insideHub","outsideHub"]) {
    const pin:Box = [[232,308],[172,218],hub === "insideHub" ? [3,22] : [-22,-3]];
    for (const [name,other] of extents) {
      if (name !== hub && name !== "yoke" && overlaps(pin,other)) return false;
    }
    extents.set(hub+":pin",pin);
  }
  return true;
}
