/** @jest-environment node */
import { buildSheetSceneFor, sceneToSvg } from "@permitzip/bim-kernel";
import { checkChainMove, checkWitness, type ChainMove } from "@permitzip/bim-moves";
import { createShowcaseDemoModel } from "../src/seed";
import { FOLD_DOOR_BAYS, FOLD_DOOR_CABINET_ID, FOLD_DOOR_LEAF_MM, farLeafClosedDeg, type FoldDoorBay } from "../src/seed/showcase-fold-door";

const model = createShowcaseDemoModel("showcase-fold-door");
const a = FOLD_DOOR_LEAF_MM;

/** One door half as a chain: jamb hinge, fold hinge, far-edge roller, head track at y = e. */
function fold(b: FoldDoorBay, toDeg = 88): ChainMove {
  const e = b.trackMm, phi2 = farLeafClosedDeg(e);
  return {
    kind: "chain", frame: { originMm: [b.hinge.x, b.hinge.y, 0], plane: "xy" },
    chain: { ground: "frame", driver: "jamb", links: [{ id: "frame" }, { id: "jambLeaf" }, { id: "farLeaf" }, { id: "carriage" }],
      joints: [
        { id: "jamb", kind: "R", a: "frame", b: "jambLeaf", at: { a: [0, 0], b: [0, 0] } },
        { id: "fold", kind: "R", a: "jambLeaf", b: "farLeaf", at: { a: [a, 0], b: [0, 0] } },
        { id: "roller", kind: "R", a: "farLeaf", b: "carriage", at: { a: [a, 0], b: [0, 0] } },
        { id: "track", kind: "P", a: "frame", b: "carriage", line: { at: [0, e], dir: [1, 0] }, point: [0, 0] },
      ] },
    links: { jambLeaf: b.jambLeafId, farLeaf: b.farLeafId },
    start: { jambLeaf: { x: 0, y: 0, deg: 0 }, farLeaf: { x: a, y: 0, deg: phi2 }, carriage: { x: a + a * Math.cos(phi2 * Math.PI / 180), y: e, deg: 0 } },
    from: 0, to: toDeg,
  };
}
const [bayA, bayB, bayC] = FOLD_DOOR_BAYS as [FoldDoorBay, FoldDoorBay, FoldDoorBay];

/** The G-450 group alone: its parts, their types and the level they sit on. */
function baysAlone() {
  const group = new Set(Object.values(model.elements).filter((e) => e.kind === "part" && e.id.startsWith("showcase-fold-")).map((e) => e.id));
  const keep = Object.values(model.elements).filter((e) => group.has(e.id) || e.kind === "level" ||
    (e.kind === "part_type" && [...group].some((id) => (model.elements[id] as { typeId?: string }).typeId === e.id)));
  return { ...model, elements: Object.fromEntries(keep.map((e) => [e.id, e])) };
}
const alone = baysAlone();
// HC-1 is 300 mm square at (550, 650) from the hinge. The jamb leaf's leading face (25 mm off its
// centreline) sweeps up from +x, so the corner with the least −x sin θ + y cos θ meets it first:
// (700, 500), when 500 cos θ − 700 sin θ = 25, at θ ≈ 33.872°, 860 mm out along the 1066.8 mm leaf.
const firstB = (Math.acos(25 / Math.hypot(500, 700)) - Math.atan2(700, 500)) * 180 / Math.PI;
const bindC = Math.asin((a + bayC.trackMm) / a) * 180 / Math.PI;

describe("G-450 four-fold door bays, on the bays alone", () => {
  it("bay A folds Clear from 0° to 88°, with a re-checkable proof", () => {
    const r = checkChainMove(alone, fold(bayA), []);
    expect(r.state).toBe("clear");
    expect(r.prefix.travel).toBe(88);
    expect(r.proof.assumes.map((x) => x.id)).toEqual(["parts-drawn-at-from"]);
    // The witness carries its obstacle claims, and the checker re-derives the clearance from them.
    expect(checkWitness(r.proof.witness)).toEqual({ status: "ok", certifiedTo: 88, obstacles: { clear: true, contact: null, pairs: 16, notCovered: [] } });
  });

  it("bay B is Blocked: the jamb leaf meets HC-1, bracketed where its face first reaches it", () => {
    const r = checkChainMove(alone, fold(bayB), []);
    expect(r.state).toBe("blocked");
    expect(r.firstContact).toMatchObject({ linkId: "jambLeaf", obstacleId: FOLD_DOOR_CABINET_ID });
    const [lo, hi] = r.firstContact!.at;
    expect(lo).toBeLessThanOrEqual(firstB);
    expect(hi).toBeGreaterThanOrEqual(firstB);
    expect(hi - lo).toBeLessThan(0.1);
    expect(r.proof.verdict).toBe("blocked");
  });

  it("bay C is Not proven past the bind near 78.89° and never Blocked: the bind is a proven turn-back of the leaf", () => {
    expect(bindC).toBeCloseTo(78.888, 3);
    const r = checkChainMove(alone, fold(bayC), []);
    expect(r.state).toBe("not-proven");
    expect(r.prefix.travel).toBeLessThan(bindC);
    expect(r.prefix.travel).toBeGreaterThan(bindC - 0.01);
    expect(r.proof.reasons[0]!.reason).toBe("driver-turns-back");
    // Driving another joint through the bind pins the leaf's furthest angle from both sides.
    expect(r.fold).toMatchObject({ kind: "peak" });
    expect(r.fold!.limit[0]).toBeLessThanOrEqual(bindC + 1e-3);
    expect(r.fold!.limit[1]).toBeGreaterThanOrEqual(bindC - 1e-3);
    expect(r.fold!.limit[1] - r.fold!.limit[0]).toBeLessThan(1e-3);
    expect(checkWitness(r.proof.witness)).toMatchObject({ status: "ok" });
  });
});

describe("G-450 in the whole Showcase model", () => {
  // Every Showcase record is bounded or explicitly not a body: civil breaklines (their
  // ground is the grading surface), the wall-to-terrain intent, plain pipe voids.
  const references = (r: ReturnType<typeof checkChainMove>) => new Set(r.coverage.filter((c) => c.grade === "reference").map((c) => c.reason));
  it("bay A folds Clear in the whole model, with nothing unresolved", () => {
    const r = checkChainMove(model, fold(bayA), []);
    expect(r.unresolvedEvidence).toEqual([]);
    expect(r.state).toBe("clear");
    expect(r.prefix.travel).toBe(88);
    for (const why of ["grading-breakline-body-is-its-surface", "kind-nature-intent", "open-void-in-uncut-host"]) expect(references(r)).toContain(why);
  });

  it("bay B is Blocked by HC-1 with its first-contact bracket", () => {
    const r = checkChainMove(model, fold(bayB), []);
    expect(r.state).toBe("blocked");
    expect(r.firstContact).toMatchObject({ linkId: "jambLeaf", obstacleId: FOLD_DOOR_CABINET_ID });
    expect(firstB).toBeCloseTo(33.872, 3);
    expect(r.firstContact!.at[0]).toBeLessThanOrEqual(firstB);
    expect(r.firstContact!.at[1]).toBeGreaterThanOrEqual(firstB);
  });

  it("bay C is Not proven past its bind", () => {
    const r = checkChainMove(model, fold(bayC), []);
    expect(r.state).toBe("not-proven");
    expect(r.unresolved).toEqual([]);
    expect(r.prefix.travel).toBeGreaterThan(bindC - 0.01);
  });

  it("sheet G-450 draws and says what each bay shows", () => {
    expect(model.elements["sheet-g450-fold-door"]).toBeDefined();
    const svg = sceneToSvg(buildSheetSceneFor(model, "sheet-g450-fold-door", { projectName: "Showcase" })).replace(/\u00a0/g, " ");
    expect(svg).toContain("SYNTHETIC FOUR-FOLD DOOR BAYS");
    expect(svg).toContain("Not proven past the bind");
  });
});
