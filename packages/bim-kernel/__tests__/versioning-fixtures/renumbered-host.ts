/**
 * The renumbered-host models, from real commands only (route_run, delete_elements, drag_run, split_run): a supply
 * trunk, and a branch that takes off a duct from one trunk piece. The same builders as
 * `../zz-merge-probe-renumbered-host.test.ts`, exported for the versioning fixtures.
 *
 * A takeoff is not a model `Connection`: it is the tap's `host` plus the trunk piece's `branches` list, so the
 * branch's command edits the host piece too.
 */
import { DEFAULT_SETTINGS, executeCommand, type Command, type ElementId, type ExecuteResult, type ModelState, type RunFitting } from "../../src";

export const FT = 304.8;
const IN = 25.4;
export const SA = { id: "sys-sa", kind: "supply_air" as const, name: "Supply Air 1" };
const TRUNK = { shape: "rect" as const, width: 14 * IN, height: 10 * IN };
const BRANCH = { shape: "round" as const, diameter: 8 * IN };
export type P = { x: number; y: number };
export type Ok = Extract<ExecuteResult, { ok: true }>;

export function run(head: ModelState, command: Command): Ok {
  const r = executeCommand(head, command);
  if (!r.ok) throw new Error(`${command.type}: ${r.error.message}`);
  return r;
}

export const trunk = (points: P[]): Command => ({ type: "route_run", idPrefix: "trunk", levelId: "lvl-1", domain: "duct", size: TRUNK, elevationMm: 10 * FT, system: SA, points });
/** The branch: first point on the trunk's centreline, then away from it (a side tap). */
export const takeoff = (segmentId: string, points: P[] = [{ x: 20 * FT, y: 10 * FT }, { x: 28 * FT, y: 10 * FT }]): Command => ({ type: "route_run", idPrefix: "br", levelId: "lvl-1", domain: "duct", size: BRANCH, elevationMm: 10 * FT, system: SA, points, from: { kind: "run_branch", segmentId } });

export function model(trunkPoints: P[]): ModelState {
  const empty: ModelState = { modelId: "probe", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  return run(run(empty, { type: "create_level", levelId: "lvl-1", name: "Level 1", elevationMm: 0 }).model, trunk(trunkPoints)).model;
}

/** trunk-s1 east (0,0)-(20',0), trunk-s2 north (20',0)-(20',20'), trunk-s3 east (20',20')-(40',20'). The takeoff is drawn at (20', 10'). */
export const L3: P[] = [{ x: 0, y: 0 }, { x: 20 * FT, y: 0 }, { x: 20 * FT, y: 20 * FT }, { x: 40 * FT, y: 20 * FT }];
/** trunk-s2 north at x = 10'; rebuilt without its first two points, trunk-s2 is the parallel leg at x = 30'. */
export const SERPENTINE: P[] = [{ x: 0, y: 0 }, { x: 10 * FT, y: 0 }, { x: 10 * FT, y: 20 * FT }, { x: 30 * FT, y: 20 * FT }, { x: 30 * FT, y: 0 }, { x: 50 * FT, y: 0 }];
export const SERPENTINE_TAKEOFF: P[] = [{ x: 10 * FT, y: 10 * FT }, { x: 50 * FT, y: 10 * FT }];

export const trunkIds = (m: ModelState) => Object.keys(m.elements).filter((id) => id.startsWith("trunk-"));

/** One side's commands from the base, with the ids and connections they touched (what the changesets give the server). */
export function side(base: ModelState, commands: readonly Command[]) {
  let head = base;
  const changed = new Set<ElementId>();
  const added: Ok["addedConnections"][number][] = [];
  const removed: Ok["removedConnections"][number][] = [];
  for (const c of commands) {
    const r = run(head, c);
    for (const id of [...r.changedIds, ...r.removedIds]) changed.add(id);
    added.push(...r.addedConnections);
    removed.push(...r.removedConnections);
    head = r.model;
  }
  // In command order, as the server's changesets list them (changeset.ts:249).
  return { head, changed: [...changed], added, removed };
}

export const at = (m: ModelState) => (id: ElementId) => m.elements[id] ?? null;

export function seg(m: ModelState | null | undefined, id: string) {
  const el = m?.elements[id];
  return el?.kind === "run_segment" ? { start: el.start, end: el.end, branches: el.branches } : undefined;
}

export const tapOf = (m: ModelState | null | undefined): RunFitting | undefined =>
  m ? Object.values(m.elements).find((e): e is RunFitting => e.kind === "run_fitting" && e.host !== undefined) : undefined;

export const refusal = (r: ExecuteResult) => (r.ok ? null : { code: r.error.code, message: r.error.message });

/** Station 9's `pieceUnder` rule over every run segment of a system: the piece whose plan line holds P, within 5 mm. */
export function pieceUnder(m: ModelState, p: P, systemId: string = SA.id): string | undefined {
  return Object.values(m.elements).find((g) => {
    if (g.kind !== "run_segment" || g.systemId !== systemId) return false;
    const dx = g.end.x - g.start.x;
    const dy = g.end.y - g.start.y;
    const L2 = dx * dx + dy * dy;
    if (L2 < 1) return false;
    const t = ((p.x - g.start.x) * dx + (p.y - g.start.y) * dy) / L2;
    return t > 0 && t < 1 && Math.abs((p.x - g.start.x) * dy - (p.y - g.start.y) * dx) / Math.sqrt(L2) < 5;
  })?.id;
}

/** Main's edits, all ordinary commands. */
export const MAIN = {
  delete: (): Command[] => [{ type: "delete_elements", ids: ["trunk-s2"], policy: "cascade" }],
  drag: (): Command[] => [{ type: "drag_run", elementId: "trunk-s2", delta: { x: 2 * FT, y: 0, z: 0 } }],
  split: (): Command[] => [{ type: "split_run", idPrefix: "sp", segmentId: "trunk-s2", atMm: 2000 }],
  /** Delete the trunk and route it again with the same idPrefix, without its first point(s): the ids shift along it. */
  rebuild: (base: ModelState, points: P[], drop: number): Command[] => [{ type: "delete_elements", ids: trunkIds(base), policy: "cascade" }, trunk(points.slice(drop))],
  /** An unrelated run elsewhere on the level: a harmless move of Main. */
  unrelated: (): Command[] => [{ type: "route_run", idPrefix: "other", levelId: "lvl-1", domain: "duct", size: TRUNK, elevationMm: 10 * FT, system: SA, points: [{ x: 0, y: 60 * FT }, { x: 30 * FT, y: 60 * FT }] }],
};
