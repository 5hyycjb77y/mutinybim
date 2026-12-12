import { leafMass, mm, optionAv2, TAPED, tipCheck, TIP_LOADS, type LeafSpec } from "./bookcases";

export interface CardInputs {
  openingWidth: number;
  frontWall: number;
  backWall: number;
  depth: number;
  books: number;
}
export const DEFAULT_CARD_INPUTS: CardInputs = {
  openingWidth: 52,
  frontWall: TAPED.cornerToJamb.inches,
  backWall: TAPED.cornerToJamb.inches,
  depth: 8.5,
  books: 18,
};
export type LeafKey = "tv" | "book";
export type Receptacle = "recessed" | "plug";
export const LEAF_MARK: Record<LeafKey, string> = { tv: "BC-A2-TV", book: "BC-A2-BOOK" };

function estimate(spec: LeafSpec) {
  const full = leafMass(spec, "high"), empty = leafMass(spec, "empty");
  const cases = [full, empty].flatMap(m => TIP_LOADS(spec).map(load => tipCheck(spec, m, load)));
  return {
    spec, fullLb: full.lb, emptyLb: empty.lb,
    averageWheelLb: full.lb / (2 * (spec.wheelsPerRail ?? 2)),
    trackReactionLb: Math.max(...cases.map(result => result.trackReactionLb)),
  };
}

export function bookcasePreview(input: CardInputs) {
  if (![input.openingWidth, input.frontWall, input.backWall, input.depth].every(n => Number.isFinite(n) && n > 0)
      || !Number.isFinite(input.books) || input.books < 0 || input.depth <= 3.25) return undefined;
  const layout = optionAv2({ ...input, booksPerFt: [input.books, input.books] });
  if (layout.tvLeaf.width < Math.max(input.openingWidth, (layout.tvLeaf.tv?.plate.width ?? 0) + 1.5)
    || layout.bookLeaf.width <= 4.25 || layout.bookParked <= layout.bookClosed) return undefined;
  return { layout, tv: estimate(layout.tvLeaf), book: estimate(layout.bookLeaf) };
}

export type Status = "clear" | "blocked" | "not-proven";
const row = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : undefined;
function records(v: unknown) { return Array.isArray(v) ? v.map(row).filter((r): r is Record<string, unknown> => r !== undefined) : []; }

export function storedMover(report: unknown, input: CardInputs, leaf: LeafKey) {
  // Stored receipts apply to one checked layout, not speculative edits or the current house.
  const reportRow = row(report), basis = row(reportRow?.bookcaseCardBasis), preview = bookcasePreview(input);
  if (!basis || (basis.version !== 1 && basis.version !== 2) || !preview) return undefined;
  if (basis.openingMm !== mm(input.openingWidth) || basis.frontWallIn !== input.frontWall
    || basis.backWallIn !== input.backWall || basis.depthIn !== input.depth) return undefined;
  if (basis.tvWidthIn !== preview.tv.spec.width || basis.bookWidthIn !== preview.book.spec.width
    || basis.heightIn !== preview.tv.spec.height) return undefined;
  const option = records(reportRow?.options).filter(o => o.key === "A2");
  const movers = records(option.length === 1 ? option[0].movers : undefined).filter(m => m.mark === LEAF_MARK[leaf]);
  if (movers.length !== 1) return undefined;
  const { layout } = preview;
  const travel = leaf === "tv" ? layout.tvClosed - layout.tvParked : layout.bookParked - layout.bookClosed;
  // The native A2 builder writes its displacement in hundredths. Never move a
  // leaf extra distance just because the old report rounded the stroke upward.
  const travelMm = mm(travel), legacy = basis.version === 1;
  if (movers[0].travelMm !== (legacy ? Math.round(travelMm * 10) / 10 : travelMm)) return undefined;
  return { record: movers[0], travelMm, legacy };
}

export function storedTravelStatus(report: unknown, input: CardInputs, leaf: LeafKey, receptacle: Receptacle): Status {
  const mover = storedMover(report, input, leaf);
  const result = row(mover?.record[receptacle === "recessed" ? "parkedToClosed" : "fix_plug"]);
  return result?.state === "blocked" || result?.state === "clear" ? result.state : "not-proven";
}
