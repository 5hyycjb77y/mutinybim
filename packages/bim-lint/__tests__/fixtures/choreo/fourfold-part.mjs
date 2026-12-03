// Station 9 bay doors: one four-fold door as a single MutinyBIM parametric part (part model schema 2).
//
// The geometry is GPT Pro D8-B's visualization proxy (returns/D8B/PRO-D8B-return/MECHANISM-SPEC.md, sections 3-5):
// four finite-thickness rectangular leaves, folding inward, driven by ONE instance parameter `fold_q` (0 closed,
// 1 stacked). Every leaf corner is a sketch point fixed by a formula of the fold angle, so the part's own solver
// moves all four leaves together. It is NOT the Door Engineering FF300 mechanism: the tender prints no hinge
// offset, trolley, arm, mass or stop, and those stay NEEDS until the shop drawings.
//
// Labels (stageB rules): PRINTED = tender text; MODEL = a supplied model field; INFERRED = derived; ASSUMED;
// ASSUMED (maker's literature) = Door Engineering's generic FF300-1 template, never a Station 9 value.
//
// Shared by build-bay-door-b.mjs (the chain step) and step-range.mjs (the stepping harness), so the part the
// model holds and the part the harness steps are the same JSON.

/** The proxy's inputs, each with its label. Lengths mm, angles degrees. */
export const PROXY = {
  opening_width: { value: 4267, label: "ASSUMED use of the PRINTED nominal width (08 06 10 p355: 4267 x 4267)" },
  leaf_height: { value: 4267, label: "ASSUMED full PRINTED nominal height; real floor and head gaps NEEDS" },
  leaf_thickness: { value: 57.15, label: "ASSUMED (maker's literature): FF300-1 generic 2.25 in leaf" },
  seal_gap: { value: 3.175, label: "ASSUMED centre body gap closed by a flexible seal (Pro D8-B)" },
  fold_limit: { value: 90, label: "ASSUMED proxy fold range; the maker's manual suggests about 95, project stop NEEDS" },
  maker_projection: { value: 1408.1125, label: "ASSUMED (maker's literature): FF300-1 max panel projection 55 7/16 in" },
  maker_side: { value: 304.8, label: "ASSUMED (maker's literature): FF300-1 12 in stack width, reserved both sides" },
  maker_back: { value: 57.15, label: "ASSUMED thickness allowance toward the exterior (Pro D8-B reservation)" },
};

// Formula pieces (part formulas: millimetres, degrees; part-model/formula.ts).
const L = "leaf_width";
const T = "leaf_thickness";
const W = "opening_width";
const C = "cos(fold_deg)";
const S = "sin(fold_deg)";
export const F = {
  leaf_width: `(${W} - seal_gap) / 4`,
  fold_deg: "fold_limit * fold_q",
  clear_width: `max(0, (${W} - seal_gap) * (1 - ${C}) - 2 * ${T} * ${S})`,
  pose_depth: `${L} * ${S} + ${T} * ${C}`,
  // max over a in [0, fold_deg] of L sin a + t cos a: the peak is at tan a = L / t (86.93 deg for the proxy).
  swept_depth: `if(fold_deg >= 90 or tan(fold_deg) >= ${L} / ${T}, sqrt(${L}^2 + ${T}^2), ${L} * ${S} + ${T} * ${C})`,
  full_sweep_depth: `if(fold_limit >= 90 or tan(fold_limit) >= ${L} / ${T}, sqrt(${L}^2 + ${T}^2), ${L} * sin(fold_limit) + ${T} * cos(fold_limit))`,
  jamb_overhang: `${T} * ${S}`,
  projected_area_m2: `leaf_height * max(0, (${W} - seal_gap) * (1 - ${C}) - 2 * ${T} * ${S}) / 1000000`,
};

// Plan corners of each leaf, counter-clockwise, as formulas of the fold angle (MECHANISM-SPEC.md section 4).
// West leaves as printed by Pro; east leaves mirrored x -> W - x with the vertex order reversed.
const LC = `${L} * ${C}`;
const LS = `${L} * ${S}`;
const TS = `${T} * ${S}`;
const TC = `${T} * ${C}`;
export const LEAVES = [
  { id: "west_jamb", name: "West jamb leaf", pts: [["0", "0"], [LC, LS], [`${LC} - ${TS}`, `${LS} + ${TC}`], [`-${TS}`, TC]] },
  { id: "west_fold", name: "West fold leaf", pts: [[LC, LS], [`2 * ${LC}`, "0"], [`2 * ${LC} + ${TS}`, TC], [`${LC} + ${TS}`, `${LS} + ${TC}`]] },
  { id: "east_jamb", name: "East jamb leaf", pts: [[`${W} + ${TS}`, TC], [`${W} - ${LC} + ${TS}`, `${LS} + ${TC}`], [`${W} - ${LC}`, LS], [W, "0"]] },
  { id: "east_fold", name: "East fold leaf", pts: [[`${W} - ${LC} - ${TS}`, `${LS} + ${TC}`], [`${W} - 2 * ${LC} - ${TS}`, TC], [`${W} - 2 * ${LC}`, "0"], [`${W} - ${LC}`, LS]] },
];

/** The same corners in plain numbers (independent of the engine): door-local mm, CCW, per leaf. */
export function leafPolygons(thetaDeg, p = values()) {
  const t = (thetaDeg * Math.PI) / 180;
  const c = Math.cos(t), s = Math.sin(t);
  const Lw = (p.opening_width - p.seal_gap) / 4, th = p.leaf_thickness, Wd = p.opening_width;
  return {
    west_jamb: [[0, 0], [Lw * c, Lw * s], [Lw * c - th * s, Lw * s + th * c], [-th * s, th * c]],
    west_fold: [[Lw * c, Lw * s], [2 * Lw * c, 0], [2 * Lw * c + th * s, th * c], [Lw * c + th * s, Lw * s + th * c]],
    east_jamb: [[Wd + th * s, th * c], [Wd - Lw * c + th * s, Lw * s + th * c], [Wd - Lw * c, Lw * s], [Wd, 0]],
    east_fold: [[Wd - Lw * c - th * s, Lw * s + th * c], [Wd - 2 * Lw * c - th * s, th * c], [Wd - 2 * Lw * c, 0], [Wd - Lw * c, Lw * s]],
  };
}

/** Closed-form proxy values at an angle (Pro D8-B section 5), for checking the engine's formula parameters. */
export function closedForm(thetaDeg, p = values()) {
  const t = (thetaDeg * Math.PI) / 180;
  const Lw = (p.opening_width - p.seal_gap) / 4, th = p.leaf_thickness;
  const peak = Math.atan(Lw / th);
  const clear = Math.max(0, (p.opening_width - p.seal_gap) * (1 - Math.cos(t)) - 2 * th * Math.sin(t));
  return {
    leaf_width: Lw,
    clear_width: clear,
    pose_depth: Lw * Math.sin(t) + th * Math.cos(t),
    swept_depth: t >= peak ? Math.hypot(Lw, th) : Lw * Math.sin(t) + th * Math.cos(t),
    jamb_overhang: th * Math.sin(t),
    projected_area_m2: (p.leaf_height * clear) / 1e6,
  };
}

export function values() {
  return Object.fromEntries(Object.entries(PROXY).map(([k, v]) => [k, v.value]));
}

const len = (name, label, extra = {}) => ({ name, label, kind: "length", ...extra });

/** The part type definition (kernel PartTypeDefinition, schema 2 model). */
export function fourfoldDefinition() {
  const sketches = [];
  const profiles = [];
  const features = [];
  for (const leaf of LEAVES) {
    const sid = `sk_${leaf.id}`;
    const at0 = leafPolygons(0)[leaf.id];
    const points = leaf.pts.map((_, i) => ({ id: `${sid}_p${i + 1}`, u: round3(at0[i][0]), v: round3(at0[i][1]) }));
    const entities = points.map((p, i) => ({ kind: "line", id: `${sid}_e${i + 1}`, a: p.id, b: points[(i + 1) % 4].id }));
    const constraints = leaf.pts.map(([u, v], i) => ({ kind: "fix", point: points[i].id, u: dim(u), v: dim(v) }));
    sketches.push({ id: sid, name: `${leaf.name} plan`, plane: "base", points, entities, constraints });
    profiles.push({ id: `pr_${leaf.id}`, name: `${leaf.name} outline`, sketch: sid, outer: { edges: entities.map((e) => e.id) } });
    features.push({ kind: "extrude", id: `leaf_${leaf.id}`, name: leaf.name, operation: "join", material: "glazed steel leaf (proxy)", profile: `pr_${leaf.id}`, start: 0, end: { param: "leaf_height" } });
  }
  const zone = (id, name, face, depth, width) => ({ id, name, purpose: "keep_out", face, depth: { formula: depth }, ...(width ? { width: { formula: width } } : {}) });
  return {
    familyName: "Four-fold bay door, visualization proxy",
    typeName: "Station 9 type E proxy 4267 x 4267, four leaves (Pro D8-B)",
    category: "generic",
    description: "Pro D8-B proxy: four finite leaves, one parameter fold_q (0 closed, 1 stacked). Not the FF300 mechanism: hinge offsets, trolleys, arms, masses and stop are NEEDS (shop drawings).",
    hosting: "free",
    typeParams: [
      len("opening_width", "Jamb-axis spacing W"),
      len("leaf_height", "Leaf height H"),
      len("leaf_thickness", "Leaf thickness t"),
      len("seal_gap", "Centre seal gap g"),
      { name: "fold_limit", label: "Fold range at fold_q = 1", kind: "angle", min: 0, max: 90 },
      len("maker_projection", "Maker reservation depth into the bay"),
      len("maker_side", "Maker reservation beyond each jamb"),
      len("maker_back", "Maker reservation toward the exterior"),
      len("leaf_width", "Leaf width L = (W - g) / 4", { formula: F.leaf_width }),
      len("full_sweep_depth", "Deepest reach into the bay over the whole range", { formula: F.full_sweep_depth }),
      { name: "proxy_basis", label: "Basis of the proxy values", kind: "text" },
    ],
    typeValues: { ...values(), proxy_basis: "Pro D8-B MECHANISM-SPEC.md sections 3-5; labels in stageB/bay-door/fourfold-part.mjs PROXY" },
    instanceParams: [
      { name: "fold_q", label: "Fold fraction q (0 closed, 1 stacked)", kind: "number", min: 0, max: 1, default: 0 },
      { name: "fold_deg", label: "Jamb leaf angle from closed", kind: "angle", formula: F.fold_deg },
      len("clear_width", "Projected clear width (vehicle passage, not airflow)", { formula: F.clear_width }),
      len("pose_depth", "Reach into the bay at this q", { formula: F.pose_depth }),
      len("swept_depth", "Deepest reach into the bay from closed to this q", { formula: F.swept_depth }),
      len("jamb_overhang", "Leaf thickness beyond each jamb axis at this q", { formula: F.jamb_overhang }),
      { name: "projected_area_m2", label: "Projected clear area, m2 (not a flow area)", kind: "number", formula: F.projected_area_m2 },
      ...["station9_source", "station9_stage", "station9_evidence", "station9_label_status", "station9_note", "station9_note_2"].map((n) => ({ name: n, label: n.replace(/_/g, " "), kind: "text" })),
    ],
    connectors: [],
    geometry: [],
    symbol: [],
    tagFields: ["mark"],
    source: { kind: "script" },
    model: {
      schema: 2,
      id: "s9bd_fourfold_proxy",
      referencePlanes: [],
      sketches,
      profiles,
      features,
      symbols: [],
      planDisplay: "model",
      types: [{ name: "Station 9 type E nominal 4267 x 4267 (proxy)", values: { opening_width: 4267, leaf_height: 4267, leaf_thickness: 57.15, seal_gap: 3.175 } }],
    },
    // Positions: the part's named states. `closed` and `stacked` take no space beyond the leaves. The two travel
    // positions are kept clear whatever the part's state (part-model/clearance.ts): the proxy's swept box and Pro's
    // broader maker reservation. Each envelope is a box against a face of the leaves' current box, so its depth is a
    // formula that subtracts the current pose: the boxes land in the same place at every fold_q.
    positions: [
      { id: "closed", name: "Closed", role: "closed", envelopes: [] },
      { id: "stacked", name: "Stacked open", role: "open", envelopes: [] },
      {
        id: "sweep", name: "Proxy swept box (computed)", role: "travel", envelopes: [
          zone("bay", "Swept reach into the bay", "left", "full_sweep_depth - pose_depth", `${W} + 2 * ${T}`),
          zone("east", "Swept east of the leaves", "front", `${T} * (1 - ${S})`),
          zone("west", "Swept west of the leaves", "back", `${T} * (1 - ${S})`),
        ],
      },
      {
        id: "maker", name: "Maker reservation (ASSUMED, FF300-1)", role: "travel", envelopes: [
          zone("bay", "Maker reservation into the bay", "left", "maker_projection - pose_depth", `${W} + 2 * maker_side`),
          zone("south", "Maker reservation toward the exterior", "right", "maker_back", `${W} + 2 * maker_side`),
          zone("east", "Maker reservation east", "front", `maker_side - ${T} * ${S}`),
          zone("west", "Maker reservation west", "back", `maker_side - ${T} * ${S}`),
        ],
      },
    ],
  };
}

function dim(src) {
  return /^-?[0-9.]+$/.test(src) ? Number(src) : { formula: src };
}
function round3(v) {
  return Math.round(v * 1000) / 1000;
}
