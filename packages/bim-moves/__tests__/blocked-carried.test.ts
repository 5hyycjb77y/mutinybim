/** @jest-environment node */
// A Blocked whose contact no certificate backs (a held body with a pad, or a piece that is not a prism along the
// plane's normal) is named in the witness, and checkWitness says it carried that contact: it does not read as a
// plain, fully re-checked ok. A re-derived contact says "re-derived".
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkSequenceMove, type SequenceMove } from "../src";
import { checkChainMove, type ChainMove } from "../src/move-chain";
import { checkWitness, witnessDigest, type MoveWitness } from "../src/geometry/moves-answer";
import { obstacleClaims } from "../src/geometry/obstacle-claims";
import type { ObstacleClaims } from "../src/geometry/obstacle-witness";
import type { ChainSegment } from "../src/geometry/chain";
import { BLOCKED_AT, DOOR, doorModel, doorSpec } from "./fixtures/folding-door-column";

function reseal(w: MoveWitness, obstacles: ObstacleClaims): MoveWitness {
  const { digest: _d, ...body } = { ...w, obstacles };
  return { ...body, digest: witnessDigest(body) };
}

// The fire station callout of move-sequence.test.ts (plane xz, mm; synthetic): closing the canopy door on an
// engine pulled out only 3000 meets the held engine, a body with a pad, so no certificate re-derives the overlap.
const frame = { originMm: [0, 0, 0] as const, plane: "xz" as const };
const door = (from: number, to: number): ChainMove => ({ kind: "chain", frame, links: { door: "door" }, from, to,
  chain: { ground: "bay", driver: "hinge", links: [{ id: "bay" }, { id: "door" }], joints: [{ id: "hinge", kind: "R", a: "bay", b: "door", at: { a: [25, 3000], b: [0, 0] } }] },
  start: { door: { x: 25, y: 3000, deg: from } }, steps: { maxStep: 5 } });
const engine = (to: number): ChainMove => ({ kind: "chain", frame, links: { engine: "engine" }, from: 0, to,
  chain: { ground: "bay", driver: "out", links: [{ id: "bay" }, { id: "engine" }], joints: [{ id: "out", kind: "P", a: "bay", b: "engine", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] }] },
  start: { engine: { x: 0, y: 0, deg: 0 } } });
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
function station(): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, min: number[], max: number[]) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: min.map((v, i) => (v + max[i]!) / 2), size: min.map((v, i) => max[i]! - v) }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "floor", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  part("door", [0, 0, 100], [50, 2500, 3000]);
  part("engine", [-8000, 0, 300], [-500, 2500, 2800]);
  return { modelId: "station", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const callout: SequenceMove = { kind: "sequence", tolMm: 0.5, steps: [{ id: "open", move: door(0, 90) }, { id: "out", move: engine(3000) }, { id: "close", move: door(90, 0) }] };

describe("a Blocked whose contact is carried says so", () => {
  it("the held engine (padded): Blocked, the contact named carried, and checkWitness lists it under carried", () => {
    const close = checkSequenceMove(station(), callout, []).steps[2]!.answer!;
    expect(close.state).toBe("blocked");
    const w = close.proof.witness, claims = w.obstacles as ObstacleClaims;
    expect(claims.contact).toBeNull();
    expect(claims.contactCarried).toMatchObject({ link: "door", other: "engine", self: false });
    const v = checkWitness(w);
    expect(v).toMatchObject({ status: "ok", obstacles: { contact: null, contactCheck: "carried", carriedContact: { with: "engine", self: false } } });
    if (v.status !== "ok") return;
    expect(v.carried).toHaveLength(1);
    expect(v.carried![0]).toContain("the contact with engine");
    expect(v.carried![0]).toContain("not re-derived");
  });

  it("a re-derived contact says re-derived, and has nothing carried", () => {
    const blocked = checkChainMove(doorModel(BLOCKED_AT), doorSpec(), []);
    const v = checkWitness(blocked.proof.witness);
    expect(v).toMatchObject({ status: "ok", obstacles: { contact: { obstacle: "column" }, contactCheck: "re-derived" } });
    expect(v.status === "ok" && v.carried).toBeFalsy();
  });

  it("a non-prism obstacle (the column's top face sheared): the producer names the contact carried, not a silent null", () => {
    const blocked = checkChainMove(doorModel(BLOCKED_AT), doorSpec(), []);
    const w = blocked.proof.witness, c = w.obstacles as ObstacleClaims, k = c.contact!;
    const top = Math.max(...c.obstacles[0]!.pieces[0]!.points.map((p) => p[2]));
    const sheared = c.obstacles.map((o) => ({ ...o, pieces: o.pieces.map((p) => ({ ...p, points: p.points.map(([u, v, h]) => [h === top ? u + 1 : u, v, h] as const) })) }));
    const again = obstacleClaims({ chain: DOOR.chain, segments: w.segments as unknown as readonly ChainSegment[], frame: c.frame, bodies: c.bodies, obstacles: sheared, clear: false, notCovered: c.notCovered,
      contact: { segment: k.segment as unknown as ChainSegment, link: k.link, piece: k.piece, obstacle: k.obstacle, opiece: k.opiece } });
    expect(again.contact).toBeNull();
    expect(again.contactCarried).toMatchObject({ link: k.link, other: "column", self: false });
    const v = checkWitness(reseal(w, again));
    expect(v).toMatchObject({ status: "ok", obstacles: { contact: null, contactCheck: "carried" } });
    expect(v.status === "ok" && v.carried?.length).toBe(1);
  });

  it("a carried contact must name real pieces and a range inside the travel, and may not sit beside a re-derived one", () => {
    const blocked = checkChainMove(doorModel(BLOCKED_AT), doorSpec(), []);
    const w = blocked.proof.witness, c = w.obstacles as ObstacleClaims;
    const cc = { link: c.contact!.link, piece: c.contact!.piece, other: "column", opiece: 0, self: false, at: [10, 11] as const };
    const reason = (o: ObstacleClaims) => { const v = checkWitness(reseal(w, o)); return v.status === "rejected" ? v.reason : v.status; };
    expect(reason({ ...c, contact: null, contactCarried: cc })).toBe("ok");
    expect(reason({ ...c, contactCarried: cc })).toBe("obstacle-input");
    expect(reason({ ...c, contact: null, contactCarried: { ...cc, other: "nowhere" } })).toBe("obstacle-input");
    expect(reason({ ...c, contact: null, contactCarried: { ...cc, at: [10, 400] } })).toBe("obstacle-contact");
  });
});
