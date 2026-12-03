// BD-02 worked examples: the doors the parametric kernel is checked on. Outside every repository.
//
// solvedProxyDoor(door): Station 9's D1117-A proxy door (Pro D8-B dimensions, ASSUMED) on part model schema 3,
//   with NO hand-written fold formula: each fold hinge is solved from its trolley closure.
// ff300Door(): the same door type with the Door Engineering FF300 geometry from the deep-research report
//   (FROM-NEON-FF300-2026-12-01.md). Every number carries the report's own label. The report is Gemini's text
//   and says of itself that its claims are unverified until checked, so MAKER here means "the report says the
//   maker prints this", not a checked reading of a drawing.

const IN = 25.4;

/** A rectangle as four fixed corners (plan, counter-clockwise). */
function quad(id, name, pts) {
  const points = pts.map((p, i) => ({ id: `${id}_p${i + 1}`, u: p[0], v: p[1] }));
  const entities = points.map((p, i) => ({ kind: "line", id: `${id}_e${i + 1}`, a: p.id, b: points[(i + 1) % 4].id }));
  return {
    sketch: { id, name, plane: "base", points, entities, constraints: points.map((p) => ({ kind: "fix", point: p.id, u: p.u, v: p.v })) },
    profile: { id: `pr_${id}`, name: `${name} outline`, sketch: id, outer: { edges: entities.map((e) => e.id) } },
  };
}

// ---------------------------------------------------------------------------------------------- the proxy door
const f = (src) => (/^-?[0-9.]+$/.test(src) ? Number(src) : { formula: src });
const CLOSED = {
  west_jamb: [["0", "0"], ["leaf_width", "0"], ["leaf_width", "leaf_thickness"], ["0", "leaf_thickness"]],
  west_fold: [["leaf_width", "0"], ["2 * leaf_width", "0"], ["2 * leaf_width", "leaf_thickness"], ["leaf_width", "leaf_thickness"]],
  east_jamb: [["opening_width", "leaf_thickness"], ["opening_width - leaf_width", "leaf_thickness"], ["opening_width - leaf_width", "0"], ["opening_width", "0"]],
  east_fold: [["opening_width - leaf_width", "leaf_thickness"], ["opening_width - 2 * leaf_width", "leaf_thickness"], ["opening_width - 2 * leaf_width", "0"], ["opening_width - leaf_width", "0"]],
};

/**
 * The proxy door, jointed, with solved closures. `door` is the Station 9 lane's fourfold-part.mjs (read only).
 * The same bodies and jamb joints as BD01-SPIKE/bay-door-regression.mjs; the two fold hinges have no value.
 */
export function solvedProxyDoor(door) {
  const def = door.fourfoldDefinition();
  const at0 = door.leafPolygons(0);
  const sketches = [], profiles = [], features = [], bodies = [];
  for (const leaf of door.LEAVES) {
    const sid = `sk_${leaf.id}`;
    const points = CLOSED[leaf.id].map((_, i) => ({ id: `${sid}_p${i + 1}`, u: Math.round(at0[leaf.id][i][0] * 1000) / 1000, v: Math.round(at0[leaf.id][i][1] * 1000) / 1000 }));
    const entities = points.map((p, i) => ({ kind: "line", id: `${sid}_e${i + 1}`, a: p.id, b: points[(i + 1) % 4].id }));
    const constraints = CLOSED[leaf.id].map(([u, v], i) => ({ kind: "fix", point: points[i].id, u: f(u), v: f(v) }));
    sketches.push({ id: sid, name: `${leaf.name} plan (closed)`, plane: "base", points, entities, constraints });
    profiles.push({ id: `pr_${leaf.id}`, name: `${leaf.name} outline`, sketch: sid, outer: { edges: entities.map((e) => e.id) } });
    features.push({ kind: "extrude", id: `leaf_${leaf.id}`, name: leaf.name, operation: "join", material: "glazed steel leaf (proxy)", profile: `pr_${leaf.id}`, start: 0, end: { param: "leaf_height" } });
    bodies.push({ id: leaf.id, name: leaf.name, features: [`leaf_${leaf.id}`] });
  }
  const z = (x, y) => ({ at: { x: f(x), y: f(y), z: 0 }, along: "z" });
  const top = (x) => ({ x: f(x), y: 0, z: { param: "leaf_height" } });
  return {
    ...def,
    model: {
      ...def.model, schema: 3, sketches, profiles, features, bodies,
      joints: [
        { kind: "revolute", id: "j_west_jamb", name: "West jamb pivot", parent: "ground", child: "west_jamb", axis: z("0", "0"), value: { param: "fold_deg" }, limits: { min: 0, max: { param: "fold_limit" } } },
        { kind: "revolute", id: "j_west_fold", name: "West fold hinge", parent: "west_jamb", child: "west_fold", axis: z("leaf_width", "0") },
        { kind: "revolute", id: "j_east_jamb", name: "East jamb pivot", parent: "ground", child: "east_jamb", axis: z("opening_width", "0"), value: { param: "fold_deg", scale: -1 }, limits: { min: { param: "fold_limit", scale: -1 }, max: 0 } },
        { kind: "revolute", id: "j_east_fold", name: "East fold hinge", parent: "east_jamb", child: "east_fold", axis: z("opening_width - leaf_width", "0") },
      ],
      // Each trolley can meet the track in two places: out toward the middle of the opening, or back over its
      // own jamb pivot. The track runs along +x, so "toward the middle" is branch 1 for the west pair, -1 for the east.
      closures: [
        { kind: "on_line", id: "west_trolley", name: "West fold leaf's top corner on the head track", point: { body: "west_fold", at: top("2 * leaf_width") }, line: { body: "ground", at: top("0"), along: "x" }, solve: { joints: ["j_west_fold"], branch: 1 } },
        { kind: "on_line", id: "east_trolley", name: "East fold leaf's top corner on the head track", point: { body: "east_fold", at: top("opening_width - 2 * leaf_width") }, line: { body: "ground", at: top("0"), along: "x" }, solve: { joints: ["j_east_fold"], branch: -1 } },
      ],
    },
  };
}

// ---------------------------------------------------------------------------------------------- the FF300 door
/**
 * FF300 numbers, each with the report's label and line (FROM-NEON-FF300-2026-12-01.md). Inches as the report
 * gives them. The report's plan frame has y = 0 at the interior face of the structural wall and the closed
 * leaves at y 4.00 to 6.25 in; `ff300Door` shifts y by -4.00 in so the leaves' exterior face is the part's
 * y = 0, which is where the proxy door's is. x = 0 is the left rough-opening jamb in both.
 */
export const FF300 = {
  opening_in: { value: 168, label: "MAKER", line: "L146, L741", note: "nominal opening 168 x 168 in" },
  leaf_width_in: { value: 41, label: "MAKER", line: "L147, L749" },
  leaf_thickness_in: { value: 2.25, label: "MAKER", line: "L147, L753" },
  gap_in: { value: 0.125, label: "MAKER", line: "L149, L757", note: "jamb-to-leaf and fold-hinge gaps" },
  floor_gap_in: { value: 1.375, label: "MAKER", line: "L150, L773", note: "leaf height 166.625 in is DERIVED from it" },
  hinge_offset_in: { value: 8, label: "MAKER", line: "L153, L781", note: "the 8 in is the maker's; reading it as a lateral offset outside the jamb (x = -8) is the report's interpretation" },
  hinge_y_in: { value: 6.25, label: "DERIVED", line: "L154", note: "jamb pivot on the leaves' interior face plane; assumes the 4 x 6 jamb tube is 4 in deep (orientation unconfirmed, L1521)" },
  fold_pin_x_in: { value: 41.1875, label: "DERIVED", line: "L140, L276", note: "fold hinge at mid-gap on the leaves' exterior face (hinge side MAKER, coordinates DERIVED)" },
  trolley_along_in: { value: 41.0, label: "DERIVED", line: "L292, L323-460", note: "trolley from the fold pin along the fold leaf; the report never states it, 41.0 reproduces its closed trolley point (82.19, 6.25)" },
  trolley_off_in: { value: 2.25, label: "DERIVED", line: "L323-460", note: "t_tr ~ t: the trolley on the interior face plane" },
  fold_limit_deg: { value: 95, label: "MAKER", line: "L276, L813, L1611", note: "about 95, a factory-set proximity switch" },
  fold_leaf_open_deg: { value: -85, label: "DERIVED", line: "L277-292", note: "fold leaf's angle to the opening at full open; assumes it lies flat on the jamb leaf. The track's skew is back-solved from this, so it is not a maker value (the track is field-angled, L14, L293)" },
  max_projection_in: { value: 55.4375, label: "MAKER", line: "L269, L805", note: "55 7/16 in from the wall's interior face; a check value, not an input" },
  clear_opening_in: { value: 167.5, label: "MAKER", line: "L682, L745", note: "a check value, not an input" },
  stack_allowance_in: { value: 12, label: "MAKER", line: "L681, L793", note: "a check value, not an input" },
};

/** The FF300 linkage's plan geometry in the part's frame, millimetres (the left half; the right is its mirror). */
export function ff300Geometry() {
  const v = Object.fromEntries(Object.entries(FF300).map(([k, e]) => [k, e.value]));
  const W = v.opening_in * IN, L = v.leaf_width_in * IN, T = v.leaf_thickness_in * IN, G = v.gap_in * IN;
  const yShift = -4.0 * IN; // report frame -> part frame (leaves' exterior face at y = 0)
  const hinge = [-v.hinge_offset_in * IN, v.hinge_y_in * IN + yShift];
  const foldPin = [v.fold_pin_x_in * IN, 0];
  const trolley = [foldPin[0] + v.trolley_along_in * IN, v.trolley_off_in * IN];
  // The trolley where the report puts it at full open: jamb leaf at fold_limit, fold leaf at fold_leaf_open_deg to the opening.
  const th = (v.fold_limit_deg * Math.PI) / 180, be = (v.fold_leaf_open_deg * Math.PI) / 180;
  const rel = [foldPin[0] - hinge[0], foldPin[1] - hinge[1]];
  const pinOpen = [hinge[0] + rel[0] * Math.cos(th) - rel[1] * Math.sin(th), hinge[1] + rel[0] * Math.sin(th) + rel[1] * Math.cos(th)];
  const arm = [trolley[0] - foldPin[0], trolley[1] - foldPin[1]];
  const trolleyOpen = [pinOpen[0] + arm[0] * Math.cos(be) - arm[1] * Math.sin(be), pinOpen[1] + arm[0] * Math.sin(be) + arm[1] * Math.cos(be)];
  const along = [trolleyOpen[0] - trolley[0], trolleyOpen[1] - trolley[1]];
  return {
    W, L, T, G, hinge, foldPin, trolley, trolleyOpen, along, yShift,
    skewDeg: (Math.atan2(along[1], -along[0]) * 180) / Math.PI,
    floorGap: v.floor_gap_in * IN, leafHeight: (v.opening_in - v.floor_gap_in) * IN, foldLimit: v.fold_limit_deg,
    jambLeaf: [[G, 0], [G + L, 0], [G + L, T], [G, T]],
    foldLeaf: [[2 * G + L, 0], [2 * G + 2 * L, 0], [2 * G + 2 * L, T], [2 * G + L, T]],
  };
}

/** The FF300 four-fold door as one schema 3 part: four leaves, two driven jamb hinges, two fold hinges solved from their trolleys on skewed tracks. */
export function ff300Door() {
  const g = ff300Geometry();
  const mirror = (p) => [g.W - p[0], p[1]];
  const mirrored = (pts) => pts.map(mirror).reverse();
  const leaves = [
    { id: "west_jamb", name: "West jamb leaf", pts: g.jambLeaf },
    { id: "west_fold", name: "West fold leaf", pts: g.foldLeaf },
    { id: "east_jamb", name: "East jamb leaf", pts: mirrored(g.jambLeaf) },
    { id: "east_fold", name: "East fold leaf", pts: mirrored(g.foldLeaf) },
  ];
  const parts = leaves.map((l) => ({ ...l, ...quad(`sk_${l.id}`, `${l.name} plan (closed)`, l.pts) }));
  const top = g.floorGap + g.leafHeight;
  const z = (p) => ({ at: { x: p[0], y: p[1], z: 0 }, along: "z" });
  const at = (p) => ({ x: p[0], y: p[1], z: top });
  return {
    familyName: "Four-fold door (FF300 geometry from the deep-research report)", typeName: "168 x 168", category: "generic", hosting: "free",
    description: "Four leaves on offset jamb hinges; each fold leaf's trolley runs in a head track set at an angle. One driver: fold_q (0 closed, 1 open)",
    typeParams: [{ name: "fold_limit", label: "Jamb leaf's angle at fold_q = 1", kind: "angle", min: 0, max: 120 }],
    typeValues: { fold_limit: g.foldLimit },
    instanceParams: [
      { name: "fold_q", label: "Fold (0 closed, 1 open)", kind: "number", min: 0, max: 1, default: 0 },
      { name: "fold_deg", label: "Jamb leaf's angle from closed", kind: "angle", formula: "fold_limit * fold_q" },
    ],
    connectors: [], geometry: [], symbol: [], tagFields: ["mark"], source: { kind: "script" },
    model: {
      schema: 3, id: "ff300_fourfold", referencePlanes: [],
      sketches: parts.map((p) => p.sketch), profiles: parts.map((p) => p.profile),
      features: parts.map((p) => ({ kind: "extrude", id: `leaf_${p.id}`, name: p.name, operation: "join", profile: p.profile.id, start: g.floorGap, end: top })),
      symbols: [], planDisplay: "model", types: [],
      bodies: parts.map((p) => ({ id: p.id, name: p.name, features: [`leaf_${p.id}`] })),
      joints: [
        { kind: "revolute", id: "j_west_jamb", name: "West jamb hinge", parent: "ground", child: "west_jamb", axis: z(g.hinge), value: { param: "fold_deg" }, limits: { min: 0, max: { param: "fold_limit" } } },
        { kind: "revolute", id: "j_west_fold", name: "West fold hinge", parent: "west_jamb", child: "west_fold", axis: z(g.foldPin) },
        { kind: "revolute", id: "j_east_jamb", name: "East jamb hinge", parent: "ground", child: "east_jamb", axis: z(mirror(g.hinge)), value: { param: "fold_deg", scale: -1 }, limits: { min: { param: "fold_limit", scale: -1 }, max: 0 } },
        { kind: "revolute", id: "j_east_fold", name: "East fold hinge", parent: "east_jamb", child: "east_fold", axis: z(mirror(g.foldPin)) },
      ],
      // Each track runs from its trolley's closed place toward its own jamb. The trolley stays on the far side
      // of the fold pin from the jamb, which is back along that direction: branch -1 on both sides.
      closures: [
        { kind: "on_line", id: "west_trolley", name: "West trolley in its head track", point: { body: "west_fold", at: at(g.trolley) }, line: { body: "ground", at: at(g.trolley), along: { x: g.along[0], y: g.along[1], z: 0 } }, solve: { joints: ["j_west_fold"], branch: -1 } },
        { kind: "on_line", id: "east_trolley", name: "East trolley in its head track", point: { body: "east_fold", at: at(mirror(g.trolley)) }, line: { body: "ground", at: at(mirror(g.trolley)), along: { x: -g.along[0], y: g.along[1], z: 0 } }, solve: { joints: ["j_east_fold"], branch: -1 } },
      ],
    },
  };
}
