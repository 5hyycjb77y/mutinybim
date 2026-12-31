// SPDX-License-Identifier: Apache-2.0
import { childrenOf, elementsOfKind, isLiveElement, leafSpaces, measureSelectedSpaceAreas, organizationOf, phaseStatusAt, planUnionAreaMm2, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { designOccupants, roomsOfSpace, spaceAreaM2, spaceLabel, spaceOutlines, type Space } from "@permitzip/bim-kernel/spaces";
import { toSI } from "@permitzip/bim-units";
import { matchBuiltinUse, SPACE_USE_LIBRARY_ID, spaceUseCatalog, type SpaceUseCatalog, type SpaceUseRow } from "./space-uses";

export interface ExitOccupantsSpec {
  /** The spaces to count, by id. A split room stands for its sub-rooms. Absent: every space standing in the active phase. */
  readonly spaces?: readonly string[];
}

export interface ExitOccupantsRow {
  readonly spaceId: string;
  readonly label: string;
  readonly use: string | null;
  readonly areaFt2: number | null;
  /** The factor read, or null when the use has none. `verified` is false until it is checked against a code library record. */
  readonly factor: { readonly ft2PerPerson: number; readonly area: "gross" | "net"; readonly source: string; readonly verified: boolean } | null;
  /** People for exits, rounded up. Null is unknown, never zero. */
  readonly people: number | null;
  /** The people ventilation is designed for (typed, or from the use's density), to compare. Never used in `people`. */
  readonly ventilationPeople: number | null;
  /** Why `people` is unknown, or null. */
  readonly reason: string | null;
}

export interface ExitOccupantsReport {
  readonly phaseId: string;
  readonly status: "counted" | "unknown";
  /** Every counted space's people, or null while any one is unknown. */
  readonly people: number | null;
  /** The people in the spaces that could be counted. Only part of the total when `status` is "unknown". */
  readonly knownPeople: number;
  readonly rows: readonly ExitOccupantsRow[];
  /** What to look at beside the count, one sentence each. */
  readonly notes: readonly string[];
  readonly review: string;
}

const FT2 = toSI(1, "ft2");
/** Walls between sub-rooms take up floor. More than this share of a split room left over is floor nobody counted. */
const SPLIT_WALL_SHARE = 0.1;
/** Sub-rooms that share more than this of a split room's floor would count the same people twice. */
const SHARED_FLOOR_SHARE = 0.01;

/** How much of a split room its sub-rooms leave out, and how much of them lies on one another, m². Null when an outline can't be measured. */
function floorOfSplit(elements: ModelState["elements"], parent: Space, children: readonly Space[]): { readonly left: number; readonly shared: number } | null {
  const outlines = (spaces: readonly Space[]) => spaces.flatMap((s) => spaceOutlines(elements, s)).map((outline) => ({ outline }));
  const [own, inside] = [outlines([parent]), outlines(children)];
  // What the parent adds to its sub-rooms is the floor none of them covers, whatever reaches outside it.
  const [covered, all] = [planUnionAreaMm2(inside), planUnionAreaMm2([...inside, ...own])];
  const each = inside.map((shape) => planUnionAreaMm2([shape]));
  if (typeof covered === "string" || typeof all === "string") return null;
  const sum = each.reduce<number>((total, a) => total + (typeof a === "number" ? a : 0), 0);
  return { left: (all - covered) / 1e6, shared: (sum - covered) / 1e6 };
}

function onAnotherFloor(elements: ModelState["elements"], a: Space, b: Space): boolean {
  const [one, other] = [a, b].map((s) => {
    const id = s.levelId ?? (s.bounds.kind === "bounded" ? s.bounds.levelId : undefined);
    const level = id ? elements[id] : undefined;
    return level?.kind === "level" ? level.elevationMm : null;
  });
  return typeof one === "number" && typeof other === "number" && Math.abs(one - other) > 1;
}

/** The row that holds a use's factor: its own, else the built-in use it stands for. */
function factorRow(use: NonNullable<Space["use"]>, catalog: SpaceUseCatalog): SpaceUseRow | null {
  const own = use.libraryId === SPACE_USE_LIBRARY_ID ? catalog.get(use.useId) : undefined;
  if (own?.occupantLoadFactor) return own;
  if (use.libraryId === SPACE_USE_LIBRARY_ID && use.builtinUseId === undefined) return own ?? null;
  const match = matchBuiltinUse(use);
  return "builtinUseId" in match ? catalog.get(match.builtinUseId) ?? null : null;
}

/**
 * People for exits: each space's floor area over its use's occupant load factor
 * (IBC Table 1004.5), rounded up per space. The ventilation count is a different
 * number from a different table and is never used in its place. A space with no
 * factor, use or area is unknown, and so is the total. Nobody is assigned to an exit.
 */
export function exitOccupantsOf(m: ModelState, spec: ExitOccupantsSpec = {}): ExitOccupantsReport {
  const org = organizationOf(m);
  const phaseId = org.activePhaseId;
  const at = org.phaseIndex.get(phaseId);
  if (at === undefined) throw new RangeError("Counting people for exits needs a valid active phase.");
  const standing = (el: BimElement) => {
    const status = phaseStatusAt(org, el, at);
    return status === "new" || status === "existing";
  };
  const spaces = Object.fromEntries(elementsOfKind(m.elements, "space").filter(standing).map((s) => [s.id, s]));
  let wanted: ReadonlySet<string> | null = null;
  const named = spec.spaces;
  if (named !== undefined) {
    if (!Array.isArray(spec.spaces) || named.length === 0) throw new RangeError("Name at least one space to count, or leave spaces out to count them all.");
    // Every space inside, not only the smallest: one between them can have floor its own sub-rooms leave out.
    const under = (id: Space["id"], seen: readonly string[] = []): string[] => childrenOf(spaces, id).flatMap((c) => (c.id === id || seen.includes(c.id) ? [] : [c.id, ...under(c.id, [...seen, id])]));
    wanted = new Set(named.flatMap((id) => {
      const space = Object.hasOwn(spaces, id) ? spaces[id] : undefined;
      if (!space) throw new RangeError(`"${id}" isn't a space standing in the active phase.`);
      return [space.id, ...under(space.id)];
    }));
  }
  const counted = (s: Space) => wanted === null || wanted.has(s.id);
  const { catalog } = spaceUseCatalog();
  const notes: string[] = [];
  const gross: string[] = [];
  const leaves = leafSpaces(spaces);
  const leafIds = new Set(leaves.map((s) => s.id));

  /** How many of the rooms a space follows aren't there to measure. */
  const goneRooms = (space: Space): number => space.bounds.kind !== "rooms" ? 0
    : new Set(space.bounds.roomIds).size - new Set(roomsOfSpace(m.elements, space).filter((r) => isLiveElement(r) && standing(r)).map((r) => r.id)).size;

  const rows = leaves.filter(counted).map((space): ExitOccupantsRow => {
    const label = spaceLabel(space);
    // A room stores its area to 0.01 m², which can lose or add a person. Its outline gives the area itself.
    const followed = space.bounds.kind === "rooms" ? measureSelectedSpaceAreas(m.elements, [space]) : null;
    const area = followed ? followed.rows[0]?.areaM2 ?? null : spaceAreaM2(m.elements, space);
    const areaM2 = area !== null && Number.isFinite(area) && area > 0 ? area : null;
    const row = space.use ? factorRow(space.use, catalog) : null;
    const f = row?.occupantLoadFactor ?? null;
    const use = space.use ? (space.use.name ?? space.use.useId) : null;
    const reason = use === null ? "No space use is set."
      : f === null ? `No occupant load factor is stored for "${use}".`
      : goneRooms(space) > 0 ? "A room it follows is gone, so its area is incomplete."
      : followed?.problems[0] ? `The rooms it follows can't be measured. ${followed.problems[0]}`
      : areaM2 === null ? "It isn't drawn yet, so it has no area."
      : null;
    const people = reason === null && f !== null && areaM2 !== null
      ? Math.max(1, Math.ceil(areaM2 / FT2 / f.ft2PerOccupant - 1e-6)) : null;
    if (people !== null) {
      if (f?.area === "gross") gross.push(label);
      if (row && (row.id !== space.use?.useId || space.use.libraryId !== SPACE_USE_LIBRARY_ID)) notes.push(`${label}: "${use}" is counted with the factor for "${row.name}".`);
      if (space.bounds.kind === "bounded" && space.bounds.open) notes.push(`${label}: its walls no longer close around it, so this counts the last area saved.`);
      if (space.occupants !== undefined && space.occupants > people) notes.push(`${label}: ${space.occupants} people are typed on the space, more than the ${people} from the factor.`);
    }
    return {
      spaceId: space.id, label, use, areaFt2: areaM2 === null ? null : Math.round((areaM2 / FT2) * 100) / 100,
      factor: f && { ft2PerPerson: f.ft2PerOccupant, area: f.area, source: [f.cite.code, f.cite.edition, f.cite.clause].filter(Boolean).join(" "), verified: f.cite.verified },
      people, ventilationPeople: designOccupants(space, areaM2)?.value ?? null, reason,
    };
  });

  // Floor of a split room that no sub-room covers would otherwise go uncounted without a word.
  for (const parent of Object.values(spaces)) {
    if (leafIds.has(parent.id) || !counted(parent)) continue;
    const unknown = (where: string, areaM2: number | null, reason: string) => rows.push({
      spaceId: parent.id, label: `${spaceLabel(parent)}, ${where}`, use: parent.use ? (parent.use.name ?? parent.use.useId) : null,
      areaFt2: areaM2 === null ? null : Math.round((areaM2 / FT2) * 100) / 100, factor: null, people: null, ventilationPeople: null, reason,
    });
    if (goneRooms(parent) > 0) { unknown("outside its sub-rooms", null, "A room it follows is gone, so floor outside its sub-rooms can't be ruled out."); continue; }
    const whole = spaceAreaM2(m.elements, parent);
    if (whole === null || !(whole > 0)) {
      // One that isn't drawn has no floor of its own to leave out. One that follows rooms does.
      if (parent.bounds.kind === "rooms") unknown("outside its sub-rooms", null, "The rooms it follows have no area to compare its sub-rooms with.");
      continue;
    }
    // Its own rooms can be on another floor, or have no outline to compare.
    const problem = parent.bounds.kind === "rooms" ? measureSelectedSpaceAreas(m.elements, [parent]).problems[0] : undefined;
    if (problem) { unknown("outside its sub-rooms", null, `The rooms it follows can't be measured. ${problem}`); continue; }
    // A sub-room on another floor covers none of this one, wherever it is in plan.
    const floor = floorOfSplit(m.elements, parent, childrenOf(spaces, parent.id).flatMap((c) => (c.kind === "space" && !onAnotherFloor(m.elements, parent, c) ? [c] : [])));
    if (floor === null) unknown("its sub-rooms", null, "Its sub-rooms can't be compared with its floor, because an outline can't be measured.");
    else {
      if (floor.left > whole * SPLIT_WALL_SHARE) unknown("outside its sub-rooms", floor.left, "No sub-room covers this floor.");
      if (floor.shared > whole * SHARED_FLOOR_SHARE) unknown("where its sub-rooms overlap", floor.shared, "More than one sub-room covers this floor, so its people would be counted twice.");
      else if (floor.shared > 0.01) notes.push(`${spaceLabel(parent)}: its sub-rooms share ${Math.round((floor.shared / FT2) * 10) / 10} ft² of floor, whose people are counted in both, so this may be a little high.`);
    }
  }

  if (gross.length > 0) {
    notes.push(`${gross.join(", ")}: the factor is for gross floor area, which takes in walls, corridors and other shared floor. Only the space's own area is counted, so compare it with the count for the whole floor.`);
  }
  if (rows.length === 0) notes.push("The active phase has no spaces to count.");
  const knownPeople = rows.reduce((sum, r) => sum + (r.people ?? 0), 0);
  const people = rows.length > 0 && rows.every((r) => r.people !== null) ? knownPeople : null;
  return {
    phaseId, status: people === null ? "unknown" : "counted", people, knownPeople, rows, notes,
    review: "Confirm each space's use, the factor and the code edition before relying on this count.",
  };
}
