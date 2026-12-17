// A two-joint arm over a workbench, in plan (mm): a shoulder at the origin, an upper arm 1000 long, an
// elbow, a forearm 600 long, each an 80 mm wide bar 100 deep. The drivers are the shoulder (0° … 90°)
// and the elbow (0° … 90°): the box is the arm's whole reach. A square post stands on the bench.
// Every part is drawn at shoulder 0°, elbow 0° (the paving's start). Closed forms for spot checks.
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import type { PaveMove } from "../../src/move-pave";

export const L1 = 1000, L2 = 600, W = 80, POST = 150;
export const SHOULDER: readonly [number, number] = [0, 90], ELBOW: readonly [number, number] = [0, 90];
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
const box = (center: number[], size: number[]) => ({ kind: "box", center, size });

/** The bench with the arm drawn at its start, and a square post centred at `post` (none when null). With
 * `gap`, each bar stops `gap` short of the elbow, so the two bars only meet when the arm folds into itself. */
export function benchModel(post: { x: number; y: number } | null, extra: { x: number; y: number }[] = [], gap = 0): ModelState {
  const elements: BimElement[] = [row("floor", "level", { name: "Floor", elevationMm: 0 })];
  const part = (id: string, len: number, width: number, position: { x: number; y: number }, center: number) => {
    elements.push(row(id + "-type", "part_type", { definition: {
      familyName: "Bench", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [box([center, 0, 0], [len, width, 100])], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" },
    } }), row(id, "part", { typeId: id + "-type", levelId: "floor", position, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  };
  part("upper-arm", L1 - gap, W, { x: 0, y: 0 }, (L1 - gap) / 2);
  part("forearm", L2 - gap, W, { x: L1, y: 0 }, (L2 + gap) / 2);
  if (post) part("post", POST, POST, { x: post.x, y: post.y }, 0);
  for (const [i, p] of extra.entries()) part(`post-${i + 2}`, POST, POST, p, 0);
  return { modelId: "bench", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}

export function armSpec(over: Partial<PaveMove> = {}): PaveMove {
  return {
    kind: "pave", frame: { originMm: [0, 0, 0], plane: "xy" },
    chain: {
      ground: "floor", driver: "shoulder", links: [{ id: "floor" }, { id: "upper" }, { id: "fore" }],
      joints: [
        { id: "shoulder", kind: "R", a: "floor", b: "upper", at: { a: [0, 0], b: [0, 0] } },
        { id: "elbow", kind: "R", a: "upper", b: "fore", at: { a: [L1, 0], b: [0, 0] } },
      ],
      drivers: [{ joint: "shoulder", from: SHOULDER[0], to: SHOULDER[1] }, { joint: "elbow", from: ELBOW[0], to: ELBOW[1] }],
    },
    links: { upper: "upper-arm", fore: "forearm" },
    start: { upper: { x: 0, y: 0, deg: 0 }, fore: { x: L1, y: 0, deg: 0 } },
    ...over,
  };
}

const RAD = Math.PI / 180;
type P = [number, number];
/** The two bars' corners at shoulder q1, elbow q2 (degrees): the closed form. */
export function barsAt(q1: number, q2: number, gap = 0): P[][] {
  const rect = (o: P, deg: number, x0: number, x1: number): P[] => {
    const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
    return ([[x0, -W / 2], [x1, -W / 2], [x1, W / 2], [x0, W / 2]] as P[]).map(([x, y]) => [o[0] + c * x - s * y, o[1] + s * x + c * y]);
  };
  const elbow: P = [L1 * Math.cos(q1 * RAD), L1 * Math.sin(q1 * RAD)];
  return [rect([0, 0], q1, 0, L1 - gap), rect(elbow, q1 + q2, gap, L2)];
}
/** Do two convex polygons overlap (float separating axes; touching counts as overlap)? */
export function overlaps(a: P[], b: P[]): boolean {
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!, q = poly[(i + 1) % poly.length]!, n: P = [q[1] - p[1], p[0] - q[0]];
    const span = (s: P[]) => s.map((x) => x[0] * n[0] + x[1] * n[1]);
    if (Math.max(...span(a)) < Math.min(...span(b)) || Math.max(...span(b)) < Math.min(...span(a))) return false;
  }
  return true;
}
export const postAt = (c: { x: number; y: number }): P[] => [[c.x - POST / 2, c.y - POST / 2], [c.x + POST / 2, c.y - POST / 2], [c.x + POST / 2, c.y + POST / 2], [c.x - POST / 2, c.y + POST / 2]];
