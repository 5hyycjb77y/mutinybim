import { parseXml, XML_LIMITS, type XmlElement } from "@permitzip/bim-kernel";
import { boringLogProblems, inLogUnit, logMm, plainNumber, type BoringCollar, type BoringLog, type BoringSample, type LogUnit } from "./log";
import { boringLogSchema } from "./schema";

/**
 * Boreholes from a DIGGS file: text in, records out. It changes no model.
 *
 * Every depth in DIGGS is measured along a line that the file names. A depth is
 * read only when it names the line of the hole it belongs to. Units stay as
 * written, and whatever isn't read is noted with its line.
 */
export const MAX_DIGGS_CHARS = 8_000_000;
const LIMITS = { ...XML_LIMITS, maxElements: 200_000 };

export interface DiggsNote { readonly line: number; readonly message: string }

/** A length as the file wrote it. `unit` is null when `uom` isn't one that is read. */
export interface DiggsLength { readonly value: number; readonly uom: string; readonly unit: LogUnit | null; readonly line: number }

export interface DiggsLayer { readonly top: number; readonly bottom: number; readonly description: string; readonly code?: string; readonly system: string; readonly line: number }
/** A layer that couldn't be read. A log without it would show a stretch that nobody logged. */
export interface DiggsLostLayer { readonly system: string; readonly line: number; readonly why: string }
/** `depth` is null when the hole was dry. */
export interface DiggsWater { readonly depth: number | null; readonly date: string | null; readonly method: string | null; readonly line: number }

export interface DiggsHole {
  readonly id: string;
  readonly name: string;
  readonly line: number;
  readonly totalDepth: DiggsLength | null;
  /** The position as written, with the coordinate system it names. It has no place in the model until a person gives one. */
  readonly position: { readonly coordinates: string; readonly crs: string | null; readonly line: number } | null;
  readonly collar: { readonly elevation: number; readonly unit: LogUnit | null; readonly datum: string | null; readonly line: number } | null;
  /** From the centre line. `unknown`: the file doesn't show it. */
  readonly shape: "vertical" | "sloped" | "unknown";
  /** The unit of the depths below. Null: the file doesn't say, or says one that isn't read. */
  readonly depthUnit: LogUnit | null;
  readonly layers: readonly DiggsLayer[];
  readonly samples: readonly BoringSample[];
  readonly water: readonly DiggsWater[];
  readonly loggedBy: string | null;
  readonly lostLayers: readonly DiggsLostLayer[];
  /** Why the collar in the file can't be used. A person can give another. */
  readonly collarProblems: readonly string[];
  /** Why this hole can't become a boring as it stands. */
  readonly problems: readonly string[];
  readonly source: string;
}

export interface DiggsRead {
  readonly ok: true;
  readonly holes: readonly DiggsHole[];
  /** What was left out, or couldn't be settled, in file order. */
  readonly notes: readonly DiggsNote[];
  /** Every element the reader has no use for, as `parent/element`, with each line it starts on. */
  readonly notRead: readonly { readonly element: string; readonly lines: readonly number[] }[];
}

const UNITS: ReadonlyMap<string, LogUnit> = new Map([["m", "m"], ["ft", "ft"], ["ftUS", "ftUS"], ["ft[US]", "ftUS"]]);

/** EPSG vertical coordinate systems whose datum and unit are read. Any other keeps its code as its datum's name. */
const VERTICAL: ReadonlyMap<string, { readonly datum: string; readonly unit: LogUnit }> = new Map([
  ["5702", { datum: "NGVD29", unit: "ftUS" }],
  ["7968", { datum: "NGVD29", unit: "m" }],
  ["5703", { datum: "NAVD88", unit: "m" }],
  ["6360", { datum: "NAVD88", unit: "ftUS" }],
  ["8228", { datum: "NAVD88", unit: "ft" }],
]);

const named = (el: XmlElement | undefined, name: string): XmlElement[] => el?.children.filter((c) => c.name === name) ?? [];
const startsOf = (el: XmlElement): XmlElement[] => el.children.flatMap((c) => [...(c.name === "startValue" ? [c] : []), ...startsOf(c)]);
const words = (el: XmlElement | undefined): string | null => el?.text.replace(/[\s\p{C}]+/gu, " ").trim() || null;
const target = (el: XmlElement | undefined): string | null => {
  // Some files leave out the "#" of a reference to an id in the same file.
  const href = el?.attributes["href"];
  return href && !/[/:]/.test(href) ? href.replace(/^#/, "") : null;
};

/** A message that quotes the file stays short enough to read. */
const brief = (message: string): string => (message.length > 500 ? `${message.slice(0, 500)}…` : message);

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d{1,3})?$/;
/** A list of numbers, or null when any part of it isn't one, or is beyond any length on Earth. */
function numbers(text: string): number[] | null {
  const parts = text.trim().split(/\s+/);
  const read = parts.map((p) => (p.length <= 40 && NUMBER.test(p) ? Number(p) : NaN));
  return read.every((n) => Math.abs(n) <= 1e9) ? read : null;
}

class Reader {
  readonly notes: DiggsNote[] = [];
  readonly notRead = new Map<string, number[]>();
  note(at: XmlElement, message: string): void { this.notes.push({ line: at.line, message }); }

  skip(el: XmlElement, parent: string): void {
    const key = `${parent}/${el.name}`;
    const lines = this.notRead.get(key);
    if (lines) lines.push(el.line);
    else this.notRead.set(key, [el.line]);
  }

  /** Lists each child that isn't one of `read`. */
  passOver(el: XmlElement | undefined, ...read: string[]): void {
    for (const c of el?.children ?? []) if (!read.includes(c.name)) this.skip(c, el?.name ?? "");
  }

  /** What each `holder` in `el` holds: every child of this name, or any child. A holder that is a link, or holds nothing that is read, is told to `empty`. */
  held(el: XmlElement, holder: string, child?: string, empty?: (why: string) => void): XmlElement[] {
    return named(el, holder).flatMap((h) => {
      const found = child === undefined ? h.children : named(h, child);
      const href = h.attributes["href"];
      if (found.length === 0) {
        const holds = href !== undefined ? `is only a link to ${href.slice(0, 80)}, which isn't followed` : h.children.length > 0 ? "holds nothing that is read" : "is empty";
        const why = `The ${holder} on line ${h.line} ${holds}.`;
        this.note(h, why);
        empty?.(why);
      } else if (child !== undefined) this.passOver(h, child);
      return found;
    });
  }

  /** Follows single children down. Where the file gives two of one, neither is chosen, and `stops` says so. */
  down(el: XmlElement | undefined, stops: string[], ...path: string[]): XmlElement | undefined {
    let at = el;
    for (const name of path) {
      const all = named(at, name);
      if (at && all.length > 1) {
        const why = `${all.length} ${PLURAL[name] ?? `${name} elements`} are given for one ${at.name}, so none is read.`;
        this.note(all[1] ?? at, why);
        stops.push(`${why.slice(0, -1)} (line ${all[1]?.line ?? at.line}).`);
        return undefined;
      }
      at = all[0];
    }
    return at;
  }
}

const PLURAL: Readonly<Record<string, string>> = {
  totalMeasuredDepth: "total depths", referencePoint: "collar positions", centerLine: "centre lines", waterLocation: "water depths", plunge: "plunges",
};

/** An attribute of a position, or of the point or line that holds it. */
const inherited = (holder: XmlElement | undefined, pos: XmlElement, name: string): string | undefined => pos.attributes[name] ?? holder?.attributes[name];

/**
 * The coordinates in a point or a line, for positions of `dimension` numbers.
 * A line may write them as one list, or as a `pos` for each point. When it
 * writes both, or declares another dimension or count, none is chosen: the
 * text says why, and no reader of numbers takes it.
 */
function coordinates(place: XmlElement | undefined, dimension: 1 | 3): XmlElement | undefined {
  const list = named(place, "posList");
  const points = named(place, "pos");
  const all = list.length > 0 ? list : points;
  const first = all[0];
  if (!first) return undefined;
  if (list.length > 0 && points.length > 0) return { ...first, text: "written both as a posList and as a pos" };
  for (const p of all) {
    const declared = inherited(place, p, "srsDimension");
    if (declared !== undefined && declared.trim() !== String(dimension)) return { ...first, text: `declared as ${declared.slice(0, 20)}-dimensional, not ${dimension}` };
    const count = p.attributes["count"];
    if (count !== undefined && Number(count) * dimension !== p.text.trim().split(/\s+/).length) return { ...first, text: `declared as ${count.slice(0, 20)} points, which it doesn't hold` };
  }
  if (all.length === 1) return first;
  const same = all.every((p) => ["srsName", "uomLabels", "axisLabels"].every((a) => p.attributes[a] === first.attributes[a]));
  return { ...first, text: same ? all.map((p) => p.text).join(" ") : "in more than one system" };
}

/** `degrees`: whether the map coordinates are angles. */
interface Heights { readonly degrees: boolean; readonly numbers: readonly number[]; readonly unit: LogUnit | null; readonly datum: string | null }

const ANGLE = /^(deg|dega|degrees?|rad|radians?|°)$/i;

/** The height a 3D position gives. DIGGS joins a horizontal and a vertical system as `…:4326_5702`, and the height is the third number. */
function heightIn(r: Reader, holder: XmlElement | undefined, pos: XmlElement): Heights | null {
  const found = numbers(pos.text);
  const crs = inherited(holder, pos, "srsName") ?? "";
  const axes = inherited(holder, pos, "axisLabels")?.trim().split(/\s+/);
  if (!found || found.length % 3 !== 0 || (axes && !/^(height|elevation|h|z|up)$/i.test(axes[2] ?? ""))) {
    r.note(pos, `The position "${words(pos)?.slice(0, 80) ?? ""}" isn't read as two coordinates and a height.`);
    return null;
  }
  const code = /:\d+_(\d+)$/.exec(crs)?.[1];
  const vertical = code === undefined ? undefined : VERTICAL.get(code);
  // Fewer than three labels don't say which axis they are for, so one that is a length counts, and one that isn't is taken to be for the map.
  const labels = inherited(holder, pos, "uomLabels")?.trim().split(/\s+/) ?? [];
  const label = labels.length >= 3 ? labels[2] : labels.find((l) => !ANGLE.test(l));
  const stated = label === undefined ? undefined : UNITS.get(label);
  if (label !== undefined && !stated) r.note(pos, `The height's unit "${label}" isn't one that is read.`);
  if (code !== undefined && !vertical) r.note(pos, `Vertical system EPSG ${code} isn't one whose name and unit are known here, so its code is kept as the datum's name.`);
  if (code === undefined) r.note(pos, crs === "" ? "The position names no coordinate system." : `"${crs}" doesn't name a vertical system.`);
  const conflict = stated !== undefined && vertical !== undefined && stated !== vertical.unit;
  if (conflict) r.note(pos, `The height is labelled ${stated}, but EPSG ${code} is in ${vertical.unit}. Neither is chosen.`);
  const unit = label === undefined ? (vertical?.unit ?? null) : conflict ? null : (stated ?? null);
  const first = labels[0];
  const degrees = first !== undefined ? ANGLE.test(first) : axes ? /^(lat|lon)/i.test(axes[0] ?? "") : [0, 1].every((i) => Math.abs(found[i] ?? NaN) <= 360);
  return { degrees, numbers: found, unit, datum: vertical?.datum ?? (code === undefined ? null : `EPSG:${code}`) };
}

/** How far apart two coordinates can be written and still be one place: about a decimetre in degrees, and a hundredth in feet or metres. */
const samePlace = (a: readonly number[], b: readonly number[], degrees: boolean): boolean =>
  [0, 1].every((i) => Math.abs((a[i] ?? NaN) - (b[i] ?? NaN)) <= (degrees ? 1e-6 : 0.01));

type Shape = DiggsHole["shape"];

/** The hole's course from its centre line. Only identical coordinates show it is vertical; nearly identical ones leave it to a person. */
function courseOf(r: Reader, at: XmlElement, track: Heights, problems: string[]): Shape {
  const n = track.numbers;
  const points = Array.from({ length: n.length / 3 }, (_, i) => n.slice(3 * i, 3 * i + 3));
  const start = points[0] ?? [];
  if (points.length < 2) {
    r.note(at, "The centre line has only one point, so it doesn't show the hole's course.");
    return "unknown";
  }
  if (!points.every((p) => samePlace(p, start, track.degrees))) {
    problems.push("its centre line slopes. Only vertical holes are handled, because a depth down a sloped hole isn't a depth below the ground.");
    return "sloped";
  }
  if (!points.every((p, i) => i === 0 || (p[2] ?? NaN) < (points[i - 1]?.[2] ?? NaN))) {
    problems.push("its centre line doesn't run downwards.");
    return "unknown";
  }
  if (points.every((p) => p[0] === start[0] && p[1] === start[1])) return "vertical";
  r.note(at, "The centre line's points are very nearly, but not exactly, over each other, so it doesn't show that the hole is vertical.");
  return "unknown";
}

/**
 * A status that says the hole was looked at and held no water, and nothing
 * else. After "dry" or "no water" it may say only when that was, in the words
 * below. Any other word might take it back ("dry at first, then wet"), so the
 * reading is left to a person.
 */
const DRY = /^(?:(?:bore ?|drill ?)?hole (?:was )?)?(?:dry|no (?:ground ?)?water)(?: hole| (?:was )?(?:seen|found|observed|encountered|noted|recorded|measured))?(?<when>[ ,(].*)?$/i;
const WHEN = /^(?:[\s,()]|\d+(?:\.\d+)?[ -]?(?:hours?|hrs?|h|days?|minutes?|mins?|weeks?)\b|\d{4}-\d{2}-\d{2}\b|(?:at|on|upon|during|after|following|and|the|of|in|time|end|completion|completing|drilling|boring|coring|auger|augering|excavation|sampling|casing|removal|pulling|withdrawal|one|two|three|a|an|hour|hours|day|days|week|weeks|later)\b)*$/i;
function saysDry(status: string): boolean {
  const m = DRY.exec(status.replace(/\.$/, ""));
  return m !== null && WHEN.test(m.groups?.["when"] ?? "");
}
/** Whether a status speaks of a dry hole at all. Beside a measured depth, one of the two is wrong. */
const mentionsDry = (status: string): boolean => /(?<!\bnot )\bdry\b(?! (?:weather|season|spell|period|conditions)\b)|\bno (?:ground ?)?water\b/i.test(status);

interface HoleParts {
  readonly name: string;
  readonly scale: string | null;
  readonly base: Omit<DiggsHole, "layers" | "samples" | "water" | "lostLayers">;
  readonly water: DiggsWater[];
  readonly layers: DiggsLayer[];
  readonly lostLayers: DiggsLostLayer[];
  readonly samples: BoringSample[];
}

const placesIn = (location: XmlElement | undefined): XmlElement[] => location?.children.filter((c) => c.name === "PointLocation" || c.name === "LinearExtent") ?? [];

/** Depths down the hole, one or two, or why they can't be read. Real files write a single depth as an extent too. */
function depthsIn(r: Reader, places: readonly XmlElement[], hole: Pick<HoleParts, "scale"> & { readonly unit: LogUnit | null }): number[] | string {
  if (places.length > 1) return `has ${places.length} depths where one is expected`;
  const place = places[0];
  r.passOver(place, "pos", "posList");
  const list = coordinates(place, 1);
  if (!place || !list) return "has no depth";
  const along = inherited(place, list, "srsName");
  if (hole.scale === null || along?.replace(/^#/, "") !== hole.scale) return `is measured along ${along ?? "a line it doesn't name"}, not down its hole`;
  const label = inherited(place, list, "uomLabels")?.trim();
  if (label && UNITS.get(label) !== hole.unit) return `is labelled "${label}", but its hole's depths are in ${hole.unit ?? "a unit that isn't read"}`;
  const read = numbers(list.text);
  return read && read.length <= 2 ? read : `has the depth "${words(list)?.slice(0, 40) ?? ""}", which can't be read`;
}

function readHole(r: Reader, el: XmlElement, id: string, file: string): HoleParts {
  const name = words(r.down(el, [], "name")) ?? id;
  const problems: string[] = [];
  r.passOver(el, "name", "role", "referencePoint", "centerLine", "linearReferencing", "totalMeasuredDepth", "plunge", "waterStrike");

  const depthEl = r.down(el, problems, "totalMeasuredDepth");
  let totalDepth: DiggsLength | null = null;
  if (depthEl) {
    const value = numbers(depthEl.text);
    const uom = depthEl.attributes["uom"] ?? "";
    const unit = UNITS.get(uom) ?? null;
    if (value?.length !== 1) r.note(depthEl, `The total depth "${words(depthEl)?.slice(0, 40) ?? ""}" isn't a number that can be read.`);
    else totalDepth = { value: value[0] ?? NaN, uom, unit, line: depthEl.line };
    if (!unit) {
      r.note(depthEl, `The total depth's unit "${uom}" isn't one that is read.`);
      problems.push(`the unit of its total depth, "${uom}", isn't one that is read.`);
    }
  }
  if (!totalDepth) problems.push("the file gives it no one total depth.");

  const collarStops: string[] = [];
  const point = r.down(el, collarStops, "referencePoint", "PointLocation");
  const posEl = coordinates(point, 3);
  r.passOver(point, "pos");
  const at = posEl ? heightIn(r, point, posEl) : null;
  const elevation = at?.numbers.length === 3 ? at.numbers[2] : undefined;

  const centre = r.down(el, problems, "centerLine", "LinearExtent");
  const listEl = coordinates(centre, 3);
  r.passOver(centre, "pos", "posList");
  const track = listEl ? heightIn(r, centre, listEl) : null;
  let shape: Shape = "unknown";
  if (centre && !track) r.note(centre, "The centre line can't be read, so it doesn't show the hole's course.");
  if (listEl && track) {
    shape = courseOf(r, listEl, track, problems);
    const start = track.numbers[2] ?? NaN;
    if (at && elevation !== undefined) {
      if (track.datum !== at.datum) collarStops.push(`its centre line is in ${track.datum ?? "no named datum"}, but its collar is in ${at.datum ?? "no named datum"}.`);
      else if (track.unit && at.unit ? Math.abs(logMm(start, track.unit) - logMm(elevation, at.unit)) > 3 : start !== elevation)
        collarStops.push(`its centre line starts at ${start} ${track.unit ?? ""}, but its collar is at ${elevation} ${at.unit ?? ""}, so its depths don't start at the collar.`);
      if (posEl && inherited(centre, listEl, "srsName") === inherited(point, posEl, "srsName") && !samePlace(track.numbers, at.numbers, at.degrees)) r.note(listEl, "The centre line starts at a different place from the collar.");
    }
    if (shape !== "sloped" && totalDepth?.unit && track.unit) {
      const length = inLogUnit(logMm(start - (track.numbers.at(-1) ?? NaN), track.unit), totalDepth.unit);
      if (Math.abs(length - totalDepth.value) > 0.01) r.note(listEl, `The centre line is ${plainNumber(Number(length.toFixed(3)))} ${totalDepth.unit} long, but the total depth is ${totalDepth.value} ${totalDepth.unit}. The total depth is kept.`);
    }
  }
  const plunge = r.down(el, problems, "plunge");
  if (plunge) {
    const angle = numbers(plunge.text);
    if (plunge.attributes["uom"] === "dega" && angle?.length === 1 && Math.abs(angle[0] ?? NaN) === 90) {
      if (shape === "unknown") shape = "vertical";
    } else {
      shape = "sloped";
      problems.push(`its plunge is ${words(plunge)?.slice(0, 40) ?? "empty"} ${plunge.attributes["uom"] ?? "with no unit"}, which isn't shown to be straight down. Only vertical holes are handled.`);
    }
  }

  const systems = named(el, "linearReferencing").flatMap((l) => named(l, "LinearSpatialReferenceSystem"));
  const own = systems.filter((s) => centre?.attributes["id"] !== undefined && target(r.down(s, problems, "linearElement")) === centre.attributes["id"]);
  if (own.length > 1) r.note(own[1] ?? el, "Two depth scales run along this hole, so no depth in it is read.");
  const scale = own.length === 1 ? own[0] : undefined;
  if (systems.length > 0 && own.length === 0) r.note(systems[0] ?? el, "The hole's depth scale doesn't run along its own centre line, so no depth in it is read.");
  if (systems.length === 0) r.note(el, `Borehole ${name} has no depth scale, so no depth in it is read.`);
  r.passOver(scale, "identifier", "linearElement", "lrm");
  const element = r.down(scale, problems, "linearElement");
  r.passOver(element);
  if (element && startsOf(element).some((s) => numbers(s.text)?.[0] !== 0)) problems.push(`its depth scale states where it starts (line ${element.line}). Only depths from the collar are read.`);
  const method = r.down(scale, problems, "lrm", "LinearReferencingMethod");
  r.passOver(method, "name", "type", "units");
  const kind = words(r.down(method, problems, "type"));
  const uom = words(r.down(method, problems, "units"));
  const depthUnit = (uom !== null && UNITS.get(uom)) || null;
  if (!scale) problems.push("it has no depth scale that can be read.");
  else {
    if (kind !== "absolute") problems.push(`its depth scale is "${kind ?? "not stated"}", and only absolute depths from the start of the hole are read.`);
    if (!depthUnit) {
      r.note(method ?? scale, `The unit of the hole's depths, "${uom ?? ""}", isn't one that is read.`);
      problems.push(`the unit of its depths, "${uom ?? ""}", isn't one that is read.`);
    }
  }

  if (totalDepth?.unit && depthUnit && totalDepth.unit !== depthUnit) {
    const turned = inLogUnit(logMm(totalDepth.value, totalDepth.unit), depthUnit);
    r.notes.push({ line: totalDepth.line, message: `The total depth, ${totalDepth.value} ${totalDepth.unit}, becomes ${plainNumber(turned)} ${depthUnit} in a log, the unit of the hole's other depths.` });
  }

  const loggers: string[] = [];
  for (const holder of named(el, "role")) {
    const role = r.down(holder, [], "Role");
    const business = r.down(role, [], "businessAssociate", "BusinessAssociate");
    const who = words(r.down(business, [], "name"));
    if (who && /^logger$/i.test(words(r.down(role, [], "rolePerformed")) ?? "")) {
      loggers.push(who);
      r.passOver(role, "rolePerformed", "businessAssociate");
      r.passOver(business, "name");
    } else r.skip(holder, el.name);
  }
  const scaleId = scale?.attributes["id"] ?? null;

  const water: DiggsWater[] = [];
  const missed = (why: string) => problems.push(`a water reading is missing. ${why}`);
  for (const strike of r.held(el, "waterStrike", "WaterStrike", missed)) {
    r.passOver(strike, "initialWaterStrikeReading", "postStrikeReading");
    if (!strike.children.some((c) => c.name === "initialWaterStrikeReading" || c.name === "postStrikeReading")) {
      const why = `The WaterStrike on line ${strike.line} holds no reading.`;
      r.note(strike, why);
      missed(why);
    }
    for (const reading of ["initialWaterStrikeReading", "postStrikeReading"].flatMap((n) => r.held(strike, n, "WaterStrikeReading", missed))) {
      r.passOver(reading, "status", "dateTime", "waterLocation");
      const date = words(r.down(reading, problems, "dateTime"));
      const status = words(r.down(reading, problems, "status"));
      const said = status ? `"${status}"` : "with no status";
      if (!date) r.note(reading, `A water reading in ${name}, ${said}, has no date.`);
      if (!status) r.note(reading, `A water reading in ${name} doesn't say how or when in the work it was taken.`);
      const located = named(reading, "waterLocation").length > 0;
      if (located && mentionsDry(status ?? "")) {
        const why = `its water reading on line ${reading.line}, ${said}, speaks of a dry hole but also gives a place for the water.`;
        r.note(reading, `In ${name}, ${why}`);
        problems.push(why);
        continue;
      }
      const depth = !located && saysDry(status ?? "") ? null : depthsIn(r, placesIn(r.down(reading, problems, "waterLocation")), { scale: scaleId, unit: depthUnit });
      if (depth === null || (typeof depth !== "string" && depth.length === 1)) water.push({ depth: depth?.[0] ?? null, date, method: status, line: reading.line });
      else problems.push(`its water reading on line ${reading.line}, ${said}, ${typeof depth === "string" ? depth : "is over a stretch and not at one depth"}.`);
    }
  }

  return {
    name, scale: scaleId, water, layers: [], lostLayers: [], samples: [],
    base: {
      id, name, line: el.line, totalDepth, shape, depthUnit, problems, collarProblems: collarStops,
      position: posEl ? { coordinates: words(posEl) ?? "", crs: inherited(point, posEl, "srsName") ?? null, line: posEl.line } : null,
      collar: posEl && at && elevation !== undefined ? { elevation, unit: at.unit, datum: at.datum, line: posEl.line } : null,
      loggedBy: loggers.join(", ") || null,
      source: `${file}, borehole ${id}, line ${el.line}`,
    },
  };
}

function readLayers(r: Reader, set: XmlElement, hole: HoleParts): void {
  const system = set.attributes["id"] ?? `line ${set.line}`;
  const remarks: { readonly depth: number; readonly line: number; readonly words: string }[] = [];
  r.passOver(set, "samplingFeatureRef", "lithologyObservation");
  if (named(set, "lithologyObservation").length === 0) r.note(set, `The set of layers ${system} for ${hole.name} holds no layers.`);
  const lost = (why: string) => hole.lostLayers.push({ system, line: set.line, why });
  for (const o of r.held(set, "lithologyObservation", "LithologyObservation", lost)) {
    const stops: string[] = [];
    const main = r.down(o, stops, "primaryLithology", "Lithology");
    const symbol = words(r.down(main, stops, "classificationSymbol"));
    const byCode = words(r.down(main, stops, "classificationCode"));
    const inside = words(r.down(main, stops, "lithDescription"));
    const beside = inside ? null : words(r.down(o, stops, "description"));
    const logged = inside ?? beside;
    r.passOver(o, "location", "primaryLithology", ...(beside ? ["description"] : []));
    r.passOver(main, "classificationSymbol", "lithDescription", ...(symbol && byCode && symbol !== byCode ? [] : ["classificationCode"]));
    const others = (main?.children ?? []).map((c) => c.name).filter((n) => !["classificationSymbol", "classificationCode", "lithDescription"].includes(n));
    if (!logged) r.note(o, `A layer in ${hole.name} has no description.`);
    const code = symbol ?? byCode;
    const description = logged ?? (others.length > 0 ? `No description in the file, only details that aren't read: ${[...new Set(others)].join(", ")}` : "No description in the file");
    const locations = named(o, "location");
    // One observation can cover more than one stretch of the hole.
    const places = locations.flatMap((l): (XmlElement | undefined)[] => {
      const found = placesIn(l);
      return found.length > 0 ? found : [undefined];
    });
    for (const place of places.length > 0 ? places : [undefined]) {
      const read = depthsIn(r, place ? [place] : [], { scale: hole.scale, unit: hole.base.depthUnit });
      const { line } = place ?? o;
      const called = `"${logged ?? code ?? "with no description"}" in ${hole.name}`;
      if (typeof read === "string" || stops.length > 0) {
        const why = `The layer ${called} ${typeof read === "string" ? read : "can't be settled"}, so it is left out.`;
        r.note(place ?? o, why);
        hole.lostLayers.push({ system, line, why });
      } else if (read.length === 1 || read[0] === read[1]) remarks.push({ depth: read[0] ?? NaN, line, words: called });
      else hole.layers.push({ top: read[0] ?? NaN, bottom: read[1] ?? NaN, description, ...(code ? { code } : {}), system, line: o.line });
    }
  }
  // Drillers write remarks at one depth among the layers. Where no layer covers that depth, it may be a layer with an end missing.
  for (const m of remarks) {
    const { totalDepth, depthUnit } = hole.base;
    const atEnd = totalDepth?.unit && depthUnit ? Math.abs(logMm(m.depth, depthUnit) - logMm(totalDepth.value, totalDepth.unit)) < 1 : false;
    const covered = atEnd || hole.layers.some((l) => l.system === system && l.top <= m.depth && m.depth < l.bottom);
    const why = `The entry ${m.words} is at one depth, ${m.depth}, ${covered ? "at the end of the hole or inside a layer, so it isn't a layer itself" : "where no layer is logged, so a layer's end may be missing"}. It is left out.`;
    r.notes.push({ line: m.line, message: why });
    if (!covered) hole.lostLayers.push({ system, line: m.line, why });
  }
}

function readSample(r: Reader, activity: XmlElement, hole: HoleParts, names: ReadonlyMap<string, readonly string[]>): void {
  r.passOver(activity, "name", "samplingFeatureRef", "samplingLocation", "samplerInsertionMethod", "totalSampleRecoveryLength");
  const own = activity.attributes["id"] ?? "";
  const id = names.get(own)?.join(", ") ?? words(r.down(activity, [], "name")) ?? (own || `line ${activity.line}`);
  const span = depthsIn(r, placesIn(r.down(activity, [], "samplingLocation")), { scale: hole.scale, unit: hole.base.depthUnit });
  if (typeof span === "string") {
    r.note(activity, `Sample ${id} in ${hole.name} ${span}, so it is left out.`);
    return;
  }
  const type = words(r.down(activity, [], "samplerInsertionMethod"));
  const recovery = r.down(activity, [], "totalSampleRecoveryLength");
  const bottom = span[1];
  hole.samples.push({
    id, ...(type ? { type } : {}), top: span[0] ?? NaN, ...(bottom === undefined ? {} : { bottom }),
    ...(words(recovery) ? { result: `recovery ${words(recovery)} ${recovery?.attributes["uom"] ?? "(no unit)"}` } : {}),
  });
}

/** Reads every borehole in a DIGGS file, or refuses the file in words. */
export function readDiggs(text: string, fileName = "DIGGS file"): DiggsRead | { readonly ok: false; readonly refused: string } {
  const refuse = (why: string) => ({ ok: false as const, refused: brief(`${fileName}: ${why}`) });
  if (text.length > MAX_DIGGS_CHARS) return refuse(`it is larger than the ${MAX_DIGGS_CHARS.toLocaleString("en-US")} characters that are read.`);
  let root: XmlElement;
  try {
    root = parseXml(text, LIMITS);
  } catch (err) {
    return refuse(`${err instanceof Error ? err.message : String(err)}.`);
  }
  if (root.name !== "Diggs") return refuse(`its first element is ${root.name}, so it isn't a DIGGS file.`);

  // A reference is only as good as the id it names. Two elements with one id make every depth on it a guess.
  const elements: XmlElement[] = [];
  const walk = (el: XmlElement): void => {
    elements.push(el);
    el.children.forEach(walk);
  };
  walk(root);
  const referred = new Set(elements.flatMap((el) => [target(el), el.attributes["srsName"]?.replace(/^#/, "")]));
  const ids = new Map<string, number>();
  const twice: string[] = [];
  for (const el of elements) {
    const id = el.attributes["id"];
    if (id === undefined || !(referred.has(id) || /^(Borehole|LinearSpatialReferenceSystem|LithologySystem|SamplingActivity)$/.test(el.name))) continue;
    const first = ids.get(id);
    if (first === undefined) ids.set(id, el.line);
    else twice.push(`the id ${id} is used on lines ${first} and ${el.line}`);
  }
  if (twice.length > 0) return refuse(`${twice.slice(0, 5).join("; ")}${twice.length > 5 ? `; and ${twice.length - 5} more` : ""}, so what refers to it can't be told apart.`);

  const r = new Reader();
  r.passOver(root, "samplingFeature", "samplingActivity", "sample", "observation");
  const holes = new Map<string, HoleParts>();
  for (const el of r.held(root, "samplingFeature")) {
    const id = el.attributes["id"];
    if (el.name !== "Borehole") r.note(el, `${el.name} ${words(named(el, "name")[0]) ?? id ?? ""} isn't a borehole, so it is left out.`);
    else if (!id) r.note(el, "A borehole has no id, so nothing can refer to it. It is left out.");
    else holes.set(id, readHole(r, el, id, fileName));
  }
  const holeOf = (el: XmlElement, what: string): HoleParts | null => {
    const id = target(r.down(el, [], "samplingFeatureRef"));
    const hole = id === null ? undefined : holes.get(id);
    if (!hole) r.note(el, `${what} belongs to ${id === null ? "no sampling feature in this file" : `${id}, which isn't a borehole that was read`}, so it is left out.`);
    return hole ?? null;
  };

  const names = new Map<string, string[]>();
  const activities = new Set(named(root, "samplingActivity").flatMap((x) => named(x, "SamplingActivity")).map((a) => a.attributes["id"]));
  for (const s of r.held(root, "sample", "Sample")) {
    const activity = target(r.down(s, [], "samplingActivityRef"));
    const name = words(r.down(s, [], "name")) ?? s.attributes["id"] ?? `line ${s.line}`;
    r.passOver(s, "name", "samplingActivityRef");
    if (activity === null || !activities.has(activity)) r.note(s, `Sample ${name} names no sampling activity in this file, so nothing says where it was taken. It is left out.`);
    else if (names.has(activity)) names.get(activity)?.push(name);
    else names.set(activity, [name]);
  }
  for (const activity of r.held(root, "samplingActivity")) {
    if (activity.name !== "SamplingActivity") { r.skip(activity, "samplingActivity"); continue; }
    const hole = holeOf(activity, "A sampling activity");
    if (hole) readSample(r, activity, hole, names);
  }
  for (const o of r.held(root, "observation")) {
    if (o.name !== "LithologySystem") { r.skip(o, "observation"); continue; }
    const hole = holeOf(o, "A set of layers");
    if (hole) readLayers(r, o, hole);
  }
  if (holes.size === 0) r.note(root, "There is no borehole in this file.");

  return {
    ok: true,
    holes: [...holes.values()].map(({ base, layers, lostLayers, samples, water }) => ({ ...base, layers, lostLayers, samples, water })),
    notes: r.notes.map((n) => ({ ...n, message: brief(n.message) })).sort((a, b) => a.line - b.line),
    notRead: [...r.notRead].map(([element, lines]) => ({ element, lines })).sort((a, b) => (a.lines[0] ?? 0) - (b.lines[0] ?? 0)),
  };
}

export interface DiggsLogOptions {
  /** The collar, when the file doesn't give one that can be read, or gives a wrong one. */
  readonly collar?: BoringCollar;
  /** Set by a person who knows the hole is vertical, when the file doesn't show it. A hole the file shows as sloped stays refused. */
  readonly vertical?: true;
  /** One set of layers by its id, when the file describes the hole more than once. Default: all of them together. */
  readonly system?: string;
}

type MadeLog = { readonly ok: true; readonly log: BoringLog } | { readonly ok: false; readonly problems: readonly string[] };

/** A hole as a boring's log, ready for `geotech.place_boring`, or everything that stops it being one. */
export function diggsBoringLog(hole: DiggsHole, options: DiggsLogOptions = {}): MadeLog {
  const made = makeLog(hole, options);
  return made.ok ? made : { ok: false, problems: made.problems.map(brief) };
}

function makeLog(hole: DiggsHole, options: DiggsLogOptions): MadeLog {
  const problems = hole.problems.map((p) => `${hole.name}: ${p}`);
  const say = (why: string) => problems.push(`${hole.name}: ${why}`);
  if (hole.shape === "unknown" && !options.vertical) say("the file doesn't show that it is vertical. Say so if the log does.");
  const read = hole.collar;
  if (!options.collar) hole.collarProblems.forEach(say);
  const collar = options.collar ?? (read?.unit && read.datum ? { elevation: read.elevation, unit: read.unit, datum: read.datum } : null);
  if (!collar) say(read ? "its collar's elevation has no unit or datum that can be read. Give the collar." : "the file gives it no collar elevation that can be read. Give the collar.");
  if (options.system !== undefined && ![...hole.layers, ...hole.lostLayers].some((l) => l.system === options.system)) say(`it has no set of layers with the id ${options.system}.`);
  const chosen = (l: { readonly system: string }) => options.system === undefined || l.system === options.system;
  for (const lost of hole.lostLayers.filter(chosen)) say(`a layer is missing (line ${lost.line}). ${lost.why}`);
  for (const w of hole.water) if (!w.date) say(`its water reading on line ${w.line} has no date.`);
  const total = hole.totalDepth;
  if (problems.length > 0 || !collar || !total?.unit || !hole.depthUnit) return { ok: false, problems };

  const log: BoringLog = {
    name: hole.name,
    tiltDeg: 0,
    collar,
    depthUnit: hole.depthUnit,
    totalDepth: total.unit === hole.depthUnit ? total.value : inLogUnit(logMm(total.value, total.unit), hole.depthUnit),
    layers: hole.layers.filter(chosen).map(({ top, bottom, description, code }) => ({ top, bottom, description, ...(code ? { code } : {}) })),
    samples: hole.samples,
    water: hole.water.map((w) => ({ depth: w.depth, date: w.date ?? "", method: w.method ?? "Not stated in the file" })),
    stopped: { reason: "not_recorded" },
    source: { document: hole.source, ...(hole.loggedBy ? { loggedBy: hole.loggedBy } : {}) },
  };
  const wrong = [...boringLogProblems(log)];
  const sets = [...new Set(hole.layers.map((l) => l.system))];
  if (wrong.length > 0 && options.system === undefined && sets.length > 1) wrong.unshift(`${hole.name}: the file has ${sets.length} sets of layers for it: ${sets.join(", ")}. Choose one.`);
  if (wrong.length === 0) {
    const shape = boringLogSchema.safeParse(log);
    if (!shape.success) wrong.push(...shape.error.issues.map((i) => `${hole.name}: ${i.path.join(".")}: ${i.message}.`));
  }
  return wrong.length > 0 ? { ok: false, problems: wrong } : { ok: true, log };
}
