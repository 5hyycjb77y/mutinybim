import { builtinPartType, outfallOf, partNode, pipeDims, runNeighbours, walkToOutfall, type BimElement, type Command, type ElementId, type GravityOutfall, type GravityOutfallRow, type ModelState, type RunSegment } from "@permitzip/bim-kernel";
import { drainageRoleOf, sewerConnectionOf } from "./read";

type Elements = Readonly<Record<string, BimElement>>;

const MM_PER_FT = 304.8;
const MM_PER_IN = 25.4;

/**
 * Drains walked to the street sewer (round 13 P13). Plumbing's sewer
 * connection (a manhole on the public main, or a tap on it) is a
 * `kernel.gravity_outfall` row, so the kernel's walk ends there exactly as it
 * ends at a civil add-on's storm structure. The findings read the drawn pipe
 * between a fixture and the outfall: the inverts it reaches, its slope, and
 * the rim the floors sit below. Nothing is guessed: a missing invert or rim
 * says what to add.
 */

/** A sewer connection as an outfall: a public sewer can surcharge, so it always asks about backwater. */
export const SEWER_CONNECTION_OUTFALL: GravityOutfallRow = {
  id: "sewer_connection",
  label: "Sewer connection",
  kinds: ["part"],
  read: (el, elements) => {
    const c = sewerConnectionOf(elements, el.id);
    return c ? { elementId: c.id, label: c.label, invertMm: c.invertMm, rimMm: c.rimMm, backwater: true } : null;
  },
};

export type OutfallWalkFindingCode = "no_outfall" | "invert_missing" | "below_invert" | "runs_uphill" | "rim_missing" | "backwater_required";

export interface OutfallWalkFinding {
  readonly code: OutfallWalkFindingCode;
  readonly message: string;
  /** What Select highlights (the low point, the uphill pipe, the branch). */
  readonly selectIds: readonly ElementId[];
  /** The fix the Checklist offers, in words, what it places, and on which pipe. */
  readonly fix?: { readonly label: string; readonly places: OutfallFixPart; readonly at: ElementId };
}

/** What a sewer walk fix places: the starter sewage ejector or backwater valve. */
export type OutfallFixPart = "ejector" | "backwater_valve";

/** The starter part types the fixes place (Plumbing's library). */
export const OUTFALL_FIX_TYPE_IDS: Readonly<Record<OutfallFixPart, string>> = { ejector: "builtin:plumbing-sewage-ejector@1", backwater_valve: "builtin:plumbing-backwater-valve@1" };

/** One drawn pipe on the walk, in flow order: its invert where flow enters and where it leaves. */
export interface OutfallProfileRow {
  readonly segmentId: ElementId;
  readonly upstreamInvertMm: number;
  readonly downstreamInvertMm: number;
  /** Fall toward the outfall, in/ft; negative when it rises. */
  readonly slopeInPerFt: number;
}

export interface OutfallWalkReport {
  readonly outfall: GravityOutfall | null;
  readonly path: readonly ElementId[];
  readonly profile: readonly OutfallProfileRow[];
  readonly findings: readonly OutfallWalkFinding[];
}

const ft = (mm: number): string => (Math.round((mm / MM_PER_FT) * 10) / 10).toLocaleString("en-US");

function levelFloorMm(elements: Elements, levelId: ElementId | undefined): number | null {
  const level = levelId ? elements[levelId] : undefined;
  return level?.kind === "level" ? level.elevationMm : null;
}

function levelName(elements: Elements, levelId: ElementId | undefined): string | null {
  const level = levelId ? elements[levelId] : undefined;
  return level?.kind === "level" ? level.name : null;
}

/** A pipe's invert at a point on its centreline, mm above project zero. */
function invertAt(elements: Elements, seg: RunSegment, z: number): number | null {
  const floor = levelFloorMm(elements, seg.levelId);
  if (floor === null) return null;
  const inside = seg.size.shape === "pipe" ? pipeDims(seg.size).idMm : 0;
  return floor + z - inside / 2;
}

/** A pipe oriented toward the next record on its path to the outfall. */
function profileRow(elements: Elements, seg: RunSegment, next: ElementId | undefined): OutfallProfileRow | null {
  const endLeads = next !== undefined && seg.links.end?.elementId === next;
  const startLeads = next !== undefined && seg.links.start?.elementId === next;
  const down = startLeads && !endLeads ? seg.start : seg.end;
  const up = down === seg.start ? seg.end : seg.start;
  const upInvert = invertAt(elements, seg, up.z);
  const downInvert = invertAt(elements, seg, down.z);
  if (upInvert === null || downInvert === null) return null;
  const planFt = Math.hypot(seg.end.x - seg.start.x, seg.end.y - seg.start.y) / MM_PER_FT;
  return { segmentId: seg.id, upstreamInvertMm: upInvert, downstreamInvertMm: downInvert, slopeInPerFt: planFt > 1e-6 ? (upInvert - downInvert) / MM_PER_IN / planFt : 0 };
}

function startLevel(elements: Elements, start: BimElement | undefined, profile: readonly OutfallProfileRow[]): ElementId | undefined {
  if (start?.kind === "part" || start?.kind === "run_segment" || start?.kind === "run_fitting") return start.levelId;
  const first = profile[0] ? elements[profile[0].segmentId] : undefined;
  return first?.kind === "run_segment" ? first.levelId : undefined;
}

/** The drawn drain from `fromId` to its outfall, with what is wrong on the way, in words. */
export function outfallWalk(model: ModelState, fromId: ElementId): OutfallWalkReport {
  const elements = model.elements;
  const walk = walkToOutfall(model, fromId);
  if ("refused" in walk) return { outfall: null, path: [], profile: [], findings: [{ code: "no_outfall", message: walk.refused, selectIds: [fromId] }] };
  const { outfall, path } = walk;
  const profile: OutfallProfileRow[] = [];
  path.forEach((id, index) => {
    const seg = elements[id];
    const row = seg?.kind === "run_segment" && seg.domain === "pipe" ? profileRow(elements, seg, path[index + 1]) : null;
    if (row) profile.push(row);
  });
  const findings: OutfallWalkFinding[] = [];

  for (const row of profile) {
    if (row.slopeInPerFt < -1e-3) {
      findings.push(uphillFinding(row, outfall));
    }
  }

  const last = profile[profile.length - 1];
  const low = last && profile.reduce((a, b) => b.downstreamInvertMm < a.downstreamInvertMm ? b : a, last);
  const levelId = startLevel(elements, elements[fromId], profile);
  const protectedByValve = path.some(id => drainageRoleOf(elements, elements[id]) === "backwater_valve");
  findings.push(...branchFindings(elements, outfall, last, low, levelId, profile[0]?.segmentId ?? fromId, protectedByValve));
  return { outfall, path, profile, findings };
}

function uphillFinding(row: OutfallProfileRow, outfall: GravityOutfall): OutfallWalkFinding {
  return { code: "runs_uphill", message: `${row.segmentId} runs uphill toward ${outfall.label}: slope it down toward ${outfall.label}`, selectIds: [row.segmentId] };
}

function branchFindings(elements: Elements, outfall: GravityOutfall, last: OutfallProfileRow | undefined,
  low: OutfallProfileRow | undefined, levelId: ElementId | undefined, branch: ElementId, protectedByValve: boolean): OutfallWalkFinding[] {
  const findings: OutfallWalkFinding[] = [];
  if (outfall.invertMm === null) {
    findings.push({ code: "invert_missing", message: `Can't check the fall to ${outfall.label} yet: add its invert`, selectIds: [outfall.elementId] });
  } else if (low && last && last.downstreamInvertMm < outfall.invertMm - 0.5) {
    findings.push({
      code: "below_invert",
      message: `Building sewer reaches ${outfall.label} ${ft(outfall.invertMm - last.downstreamInvertMm)} ft below its invert: it can't drain by gravity`,
      selectIds: [low.segmentId],
      fix: { label: "Add an ejector here", places: "ejector", at: low.segmentId },
    });
  }

  if (outfall.backwater) {
    const floor = levelFloorMm(elements, levelId);
    if (outfall.rimMm === null) {
      findings.push({ code: "rim_missing", message: `Can't check for backwater yet: add ${outfall.label}'s rim`, selectIds: [outfall.elementId] });
    } else if (floor !== null && floor < outfall.rimMm - 0.5 && !protectedByValve) {
      findings.push({
        code: "backwater_required",
        message: `Fixtures on ${levelName(elements, levelId) ?? "this level"} sit below ${outfall.label}'s rim: a backwater valve is required on their branch`,
        selectIds: [branch],
        fix: { label: "Place a backwater valve", places: "backwater_valve", at: branch },
      });
    }
  }
  return findings;
}

/**
 * The command a fix runs: the starter ejector at the low point's downstream
 * end, or the starter backwater valve halfway along the branch, on that
 * pipe's level at its height. The part arrives placed and unconnected; the
 * person connects it on the pipe. Refuses in words when Plumbing's starter
 * library isn't here.
 */
export function outfallFixCommand(model: ModelState, fix: NonNullable<OutfallWalkFinding["fix"]>, partId: string): Command | { readonly refused: string } {
  const seg = model.elements[fix.at];
  if (seg?.kind !== "run_segment") return { refused: `${fix.at} isn't a drawn pipe any more: walk the drain again` };
  const typeId = OUTFALL_FIX_TYPE_IDS[fix.places];
  const pinned = model.elements[typeId]?.kind === "part_type";
  const entry = pinned ? undefined : builtinPartType(typeId);
  if (!pinned && !entry) return { refused: `${fix.places === "ejector" ? "A sewage ejector" : "A backwater valve"} comes from Plumbing and gas's starter library, which isn't on here: turn on Plumbing and gas` };
  const at = fix.places === "ejector" ? seg.end : { x: (seg.start.x + seg.end.x) / 2, y: (seg.start.y + seg.end.y) / 2, z: (seg.start.z + seg.end.z) / 2 };
  return { type: "place_part", partId, typeId, ...(entry ? { partType: entry.definition } : {}), levelId: seg.levelId, position: { x: at.x, y: at.y }, offsetMm: at.z };
}

interface DrainNode {
  readonly element: BimElement;
  readonly neighbours: string[];
  readonly upstream: string[];
  readonly outfall: GravityOutfall | null;
  distance?: number;
  downstream?: DrainNode;
  row?: OutfallProfileRow;
  first?: OutfallProfileRow;
  last?: OutfallProfileRow;
  low?: OutfallProfileRow;
  protectedByValve?: boolean;
  destination?: ElementId;
}

/** Index just the connected run. A part's connectors remain distinct graph nodes. */
function connectedDrains(elements: Elements, starts: string[]): Map<string, DrainNode> {
  const graph = new Map<string, DrainNode>();
  const queue = new Set(starts);
  for (const node of queue) {
    const separator = node.indexOf("#");
    const element = elements[separator < 0 ? node : node.slice(0, separator)];
    if (!element) continue;
    const neighbours = runNeighbours(elements, node);
    graph.set(node, { element, neighbours, upstream: [], outfall: outfallOf(element, elements) });
    for (const next of neighbours) queue.add(next);
  }
  for (const [node, drain] of graph) {
    for (const next of drain.neighbours) graph.get(next)?.upstream.push(node);
  }
  return graph;
}

/** Distances to the nearest outfall let each pipe pick the same shortest path as
 * walkToOutfall, including its neighbour-order tie break in a loop or between outfalls. */
function routeToOutfalls(elements: Elements, graph: Map<string, DrainNode>): void {
  const queue: DrainNode[] = [];
  for (const node of graph.values()) {
    if (node.outfall) {
      node.distance = 0;
      node.destination = node.outfall.elementId;
      queue.push(node);
    }
  }
  for (const node of queue) {
    const distance = node.distance as number;
    for (const key of node.upstream) {
      const upstream = graph.get(key);
      if (upstream && upstream.distance === undefined) {
        upstream.distance = distance + 1;
        queue.push(upstream);
      }
    }
    if (distance === 0) continue;
    for (const key of node.neighbours) {
      const next = graph.get(key);
      if (next?.distance === distance - 1) {
        node.downstream = next;
        node.destination = next.destination;
        summariseDrain(elements, node, next);
        break;
      }
    }
  }
}

/** Downstream summaries are ready in distance order, including paths shared by many heads. */
function summariseDrain(elements: Elements, node: DrainNode, next: DrainNode): void {
  const el = node.element;
  const row = el.kind === "run_segment" && el.domain === "pipe" ? profileRow(elements, el, next.element.id) : null;
  if (row) node.row = row;
  node.first = row ?? next.first;
  node.last = next.last ?? node.first;
  node.low = next.low;
  // The single-head report starts its minimum at the last pipe, then takes
  // the first strictly lower point in flow order. Preserve that fix target on ties.
  if (row && (!node.low || row.downstreamInvertMm < node.low.downstreamInvertMm ||
    (row.downstreamInvertMm === node.low.downstreamInvertMm && node.low !== node.last))) node.low = row;
  node.protectedByValve = next.protectedByValve || drainageRoleOf(elements, el) === "backwater_valve";
}

function isBranchHead(graph: Map<string, DrainNode>, seg: RunSegment): boolean {
  return [seg.links.start, seg.links.end].some(link => {
    if (!link) return true;
    const port = graph.get(partNode(link.elementId, link.port));
    // A terminal fixture ends the path. An inline part's other connector continues it.
    return port !== undefined && !port.outfall && port.neighbours.length === 1;
  });
}

/** Findings for the fixture and open-ended branches that drain to this outfall. */
export function outfallWalkFindingsAt(model: ModelState, outfallId: ElementId): OutfallWalkFinding[] {
  const elements = model.elements;
  const part = elements[outfallId];
  if (part?.kind !== "part") return [];
  const outfall = outfallOf(part, elements);
  if (!outfall) return [];
  const graph = connectedDrains(elements, Object.keys(part.links ?? {}).map(port => partNode(part.id, port)));
  routeToOutfalls(elements, graph);
  const findings: OutfallWalkFinding[] = [];
  const checked = new Set<DrainNode>();
  const seen = new Set<string>();
  for (const head of graph.values()) {
    const seg = head.element;
    if (head.destination !== outfallId || seg.kind !== "run_segment" || seg.domain !== "pipe" || !isBranchHead(graph, seg)) continue;
    // Only check paths actually serving a head. Siblings share the checked suffix.
    for (let at: DrainNode | undefined = head; at && !checked.has(at); at = at.downstream) {
      checked.add(at);
      if (at.row && at.row.slopeInPerFt < -1e-3) findings.push(uphillFinding(at.row, outfall));
    }
    for (const finding of branchFindings(elements, outfall, head.last, head.low, seg.levelId,
      head.first?.segmentId ?? seg.id, head.protectedByValve === true)) {
      const key = JSON.stringify([finding.code, finding.message, finding.selectIds]);
      if (!seen.has(key)) findings.push(finding);
      seen.add(key);
    }
  }
  return findings;
}
