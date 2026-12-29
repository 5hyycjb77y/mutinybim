import { recordsOfKinds, isLiveElement, type BimElement, type StoredAddOnElement, type Vec2 } from "@permitzip/bim-kernel";
import type { ElementKindItem, PackClass, PlanGraphic } from "@permitzip/bim-pack/runtime";
import { GEOTECH_CLASS, GEOTECH_KIND, GEOTECH_PACK_ID } from "./ids";
import { boringLogProblems, type BoringLog } from "./log";
import { placeCollar, proposedGradeAt } from "./overlay";
import { readLog, type LogReadout } from "./readout";
import { boringLogSchema } from "./schema";
import { boringSection, holesOnSection } from "./section";

export type BoringRecord = StoredAddOnElement<{
  readonly kind: typeof GEOTECH_KIND.boring;
  readonly levelId: string;
  /** The collar in plan, model mm. */
  readonly position: Vec2;
  readonly boring: BoringLog;
}>;

declare module "@permitzip/bim-kernel/types" {
  interface AddOnElementTypes { "geotech.boring": BoringRecord }
}

/** A stored record as a boring, or why it isn't one. */
export function decodeBoring(record: object | undefined): { readonly ok: true; readonly boring: BoringRecord } | { readonly ok: false; readonly reason: string } {
  const r = record as Partial<BoringRecord> | undefined;
  if (r?.kind !== GEOTECH_KIND.boring) return { ok: false, reason: "It isn't a boring." };
  if (typeof r.levelId !== "string" || !Number.isFinite(r.position?.x) || !Number.isFinite(r.position?.y)) return { ok: false, reason: "The boring has no level or no position." };
  const parsed = boringLogSchema.safeParse(r.boring);
  if (!parsed.success) return { ok: false, reason: `The boring's log can't be read: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}.` };
  const problems = boringLogProblems(parsed.data);
  return problems.length > 0 ? { ok: false, reason: problems.join(" ") } : { ok: true, boring: r as BoringRecord };
}

export type BoringReadout = LogReadout & { readonly id: string; readonly position: Vec2 };

/** One boring read against the site as it stands now; null when `id` isn't a boring that can be read. */
export function boringReadout(elements: Readonly<Record<string, BimElement>>, id: string): BoringReadout | null {
  const el = elements[id];
  const read = isLiveElement(el) ? decodeBoring(el) : null;
  if (!read?.ok) return null;
  const { boring: log, position } = read.boring;
  return { id, position, ...readLog(log, placeCollar(elements, log.collar), proposedGradeAt(elements, position)) };
}

export function boringRecords(elements: Readonly<Record<string, BimElement>>): readonly BimElement[] {
  return recordsOfKinds(elements, [GEOTECH_KIND.boring]).filter(isLiveElement);
}

export const GEOTECH_CLASSES: readonly PackClass[] = [
  {
    id: GEOTECH_CLASS.boring,
    label: "Soil boring",
    discipline: "civil",
    recognize: { elementKinds: [GEOTECH_KIND.boring] },
    description: "One soil boring as it was logged: layers, samples and water readings by depth, with its collar elevation and datum",
  },
];

const SYMBOL_RADIUS_PAPER_MM = 2;

/** A circle with a cross through it, and the hole's name. */
function planSymbol(at: Vec2, name: string, scale: number): readonly PlanGraphic[] {
  const r = SYMBOL_RADIUS_PAPER_MM * scale;
  return [
    { form: "arc", center: at, radiusMm: r, startDeg: 0, sweepDeg: 360, pen: "medium" },
    { form: "line", a: { x: at.x - r, y: at.y }, b: { x: at.x + r, y: at.y }, pen: "thin" },
    { form: "line", a: { x: at.x, y: at.y - r }, b: { x: at.x, y: at.y + r }, pen: "thin" },
    { form: "text", at: { x: at.x + r * 1.4, y: at.y + r * 0.6 }, text: name, heightMm: 2.5, rotationDeg: 0, bold: true },
  ];
}

export const GEOTECH_ELEMENT_KINDS: readonly ElementKindItem[] = [
  {
    kind: GEOTECH_KIND.boring,
    classId: GEOTECH_CLASS.boring,
    label: "Soil boring",
    // What was found at a place, not a body: it clashes with nothing and is left out of IFC, which says so.
    nature: "record",
    upgrade: { newForOlderPeers: true },
    shape: {
      fields: [
        { name: "levelId", form: "id" },
        { name: "position", form: "point", authored: true },
        { name: "boring", form: "geotech.boring_log", authored: true },
      ],
      accepts: (record) => decodeBoring(record).ok,
      points: (el) => { const read = decodeBoring(el); return read.ok ? [read.boring.position] : []; },
    },
    anchor: (el) => { const read = decodeBoring(el); return read.ok ? read.boring.position : null; },
    read: (record) => { const read = decodeBoring(record); return read.ok ? { ok: true } : read; },
    validateValues: (_, incoming) => {
      const key = Object.keys(incoming).find((k) => k.startsWith(`${GEOTECH_PACK_ID}.`));
      return key ? `${key} can't be set on a boring. Its measurements are in its log: revise the boring instead.` : null;
    },
    tagText: (el) => { const read = decodeBoring(el); return read.ok ? read.boring.boring.name : null; },
    pickShape: (el) => { const read = decodeBoring(el); return read.ok ? { form: "point", at: read.boring.position, radiusMm: 500 } : null; },
    planGraphics: (el, ctx) => { const read = decodeBoring(el); return read.ok && !ctx.lookingUp ? planSymbol(read.boring.position, read.boring.boring.name, ctx.scale) : []; },
    sectionGraphics: (el, ctx) => {
      const holes = boringRecords(ctx.elements).flatMap((other) => {
        const read = decodeBoring(other);
        return read.ok ? [{ id: other.id, name: read.boring.boring.name, position: read.boring.position, placed: placeCollar(ctx.elements, read.boring.boring.collar).status === "placed" }] : [];
      });
      // The context gives where the cut starts and which way it runs. Its views say how far.
      const lengths = Object.values(ctx.elements).flatMap((v) => {
        const cut = v.kind === "view" ? v.props?.section : undefined;
        if (!cut || Math.hypot(cut.start.x - ctx.cutStart.x, cut.start.y - ctx.cutStart.y) > 1) return [];
        const along = { x: cut.end.x - cut.start.x, y: cut.end.y - cut.start.y };
        const run = along.x * ctx.axis.x + along.y * ctx.axis.y;
        return run > 0 && Math.abs(along.x * ctx.axis.y - along.y * ctx.axis.x) <= 1 ? [run] : [];
      });
      const seen = holesOnSection(holes, { ...ctx, ...(lengths.length > 0 ? { cutLengthMm: Math.max(...lengths) } : {}) }).get(el.id);
      const readout = seen && boringReadout(ctx.elements, el.id);
      if (!readout) return [];
      const grade = proposedGradeAt(ctx.elements, readout.position);
      return boringSection(readout, seen, ctx.scale, grade.status === "read" ? grade.modelZMm : ctx.floorMm);
    },
  },
];
