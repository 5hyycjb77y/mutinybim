// SPDX-License-Identifier: Apache-2.0
import { elementsOfKind, lengthText, unitSystemOf, type ModelState, type UnitSystem, type Vec2 } from "@permitzip/bim-kernel";
import { to } from "@permitzip/bim-units";
import { METAL_DECK_CLASS } from "./catalog";
import { frameOf, type FrameDeck } from "./frame";
import { deckBands, SAME_LINE_MM } from "./tributary";
import { liveLoadRate } from "./live-loads";

/**
 * A metal deck against the values the engineer states from the deck maker's
 * table: its total uniform load against the allowable load, and its greatest
 * span against the span that load is for. No table ships with the program.
 * Wind uplift and diaphragm shear are not checked.
 */

export const DECK_NOT_CHECKED = "Wind uplift and diaphragm shear are not checked.";
/** Deck past its last support that is still an edge detail, not a cantilever to check. */
const EDGE_MM = 305;


export interface DeckSpans {
  /** The greatest distance between neighbouring supports anywhere under the deck; null where no strip has two. */
  readonly spanMm: number | null;
  /** The furthest the deck runs past its first or last support. */
  readonly overhangMm: number;
  /** Some strip of the deck has fewer than two supports. */
  readonly unsupported: boolean;
}

/** A strip along a side of the deck no wider than an edge detail: a beam may stop that short of the side. */
function isEndClearance(f: { readonly pMin: number; readonly pMax: number }, from: number, to: number): boolean {
  return (from - f.pMin <= SAME_LINE_MM || f.pMax - to <= SAME_LINE_MM) && to - from <= EDGE_MM && f.pMax - f.pMin > EDGE_MM;
}

/**
 * The spans under a deck, strip by strip across it: a short support shortens the span only where it lies. Supports are
 * the beams square to the span, as the load path reads them.
 */
export function deckSpans(deck: Pick<FrameDeck, "outline" | "spanDirectionDeg">, supports: readonly { readonly start: Vec2; readonly end: Vec2 }[]): DeckSpans {
  let spanMm: number | null = null, overhangMm = 0, unsupported = false;
  for (const { f, from, to, lines } of deckBands(deck, supports)) {
    // End clearance is allowed only at an outside edge. Even a narrow gap
    // between two beam ends exposes the full span across that gap.
    if (isEndClearance(f, from, to)) continue;
    const here = lines.map(l => l.t);
    const first = here[0], last = here[here.length - 1];
    if (first === undefined || last === undefined || last - first <= SAME_LINE_MM) {
      unsupported = true;
      continue;
    }
    overhangMm = Math.max(overhangMm, first - f.sMin, f.sMax - last);
    for (let k = 1; k < here.length; k++) spanMm = Math.max(spanMm ?? 0, (here[k] ?? 0) - (here[k - 1] ?? 0));
  }
  return { spanMm, overhangMm, unsupported };
}

export interface DeckOverhang {
  /** The beams last along this edge, in order across the deck. */
  readonly beamIds: readonly string[];
  /** The furthest the deck runs past them. */
  readonly pastMm: number;
}

/**
 * The deck's edges across its span, up to two, that run too far past their last beam to be a cantilever: more than an
 * edge detail, on top of half the next bay where there is one. The tributary strips give that beam everything out to
 * the edge. The load path reads no walls, so one may hold the edge.
 */
export function deckOverhangs(deck: Pick<FrameDeck, "outline" | "spanDirectionDeg">, supports: readonly { readonly id: string; readonly start: Vec2; readonly end: Vec2 }[]): DeckOverhang[] {
  const edges = [0, 1].map(() => ({ beamIds: new Set<string>(), pastMm: 0 }));
  for (const { f, from, to, lines } of deckBands(deck, supports)) {
    // A beam cut a little short of the deck's side still holds its edge, as in `deckSpans`.
    if (isEndClearance(f, from, to)) continue;
    const first = lines[0], last = lines[lines.length - 1];
    if (!first || !last) continue;
    const second = lines.find((l) => l.t - first.t > SAME_LINE_MM), beforeLast = lines.findLast((l) => last.t - l.t > SAME_LINE_MM);
    for (const [edge, line, pastMm, next] of [[edges[0], first, first.t - f.sMin, second], [edges[1], last, f.sMax - last.t, beforeLast]] as const) {
      if (!edge || pastMm <= EDGE_MM + (next ? Math.abs(next.t - line.t) / 2 : 0)) continue;
      edge.beamIds.add(line.support.id);
      edge.pastMm = Math.max(edge.pastMm, pastMm);
    }
  }
  return edges.filter((edge) => edge.beamIds.size > 0).map((edge) => ({ beamIds: [...edge.beamIds], pastMm: edge.pastMm }));
}

export interface MetalDeckCheck extends DeckSpans {
  readonly deckId: string;
  readonly label: string;
  readonly status: "ok" | "over" | "not_checked";
  /** What is over or missing, then what no check here covers. */
  readonly why: string;
  readonly selfWeightPsf: number | null;
  readonly superimposedDeadPsf: number | null;
  readonly liveLoadPsf: number | null;
  /** Self-weight, superimposed dead and live load together; null when one of them is missing. */
  readonly totalPsf: number | null;
  readonly allowablePsf: number | null;
  readonly maxSpanMm: number | null;
  /** Where the allowable load and span came from, as entered. */
  readonly source: string | null;
}

const psf = (v: number): string => `${Math.round(v * 10) / 10} psf`;

function checkOne(deck: FrameDeck, spans: DeckSpans, units: UnitSystem): MetalDeckCheck {
  const live = deck.useId ? liveLoadRate(deck.useId) : null;
  const liveLoadPsf = live ? to(live.value, "psf") : null;
  const { selfWeightPsf, superimposedDeadPsf, allowablePsf, maxSpanMm, capacitySource: source } = deck;
  const totalPsf = selfWeightPsf === null || superimposedDeadPsf === null || liveLoadPsf === null ? null : selfWeightPsf + superimposedDeadPsf + liveLoadPsf;
  const over = [
    ...(totalPsf !== null && allowablePsf !== null && totalPsf > allowablePsf + 1e-9 ? [`${psf(totalPsf)} is more than the allowable ${psf(allowablePsf)}`] : []),
    ...(spans.spanMm !== null && maxSpanMm !== null && spans.spanMm > maxSpanMm + 1 ? [`it spans ${lengthText(spans.spanMm, units)}, more than ${lengthText(maxSpanMm, units)}`] : []),
  ];
  const missing = [
    ...(selfWeightPsf === null ? ["no self-weight"] : []),
    ...(superimposedDeadPsf === null ? ["no stated superimposed dead load"] : []),
    ...(liveLoadPsf === null ? ["no use with a live load"] : []),
    ...(allowablePsf === null ? ["no allowable load"] : []),
    ...(maxSpanMm === null ? ["no maximum span"] : []),
    ...(source === null ? ["no source for its values"] : []),
    ...(spans.unsupported || spans.spanMm === null ? ["part of it has no two supports square to its span"] : []),
    ...(spans.overhangMm > EDGE_MM ? [`it runs ${lengthText(spans.overhangMm, units)} past a support, which is not checked`] : []),
  ];
  const status = over.length ? "over" : missing.length ? "not_checked" : "ok";
  const said = [...over, ...missing].join("; ");
  return {
    ...spans, deckId: deck.id, label: deck.label, status, why: `${said ? `${deck.label}: ${said}. ` : ""}${DECK_NOT_CHECKED}`,
    selfWeightPsf, superimposedDeadPsf, liveLoadPsf, totalPsf, allowablePsf, maxSpanMm, source,
  };
}

/** Every metal deck in the model against its stated values, or only those named. */
export function metalDeckChecks(model: ModelState, ids?: readonly string[]): MetalDeckCheck[] {
  const frame = frameOf(model);
  const decks = new Map<string, FrameDeck>(frame.decks.map((d) => [d.id, d]));
  const wanted = ids ? new Set(ids) : null;
  const units = unitSystemOf(model);
  return elementsOfKind(model.elements, "slab").flatMap((s) => {
    const deck = s.classId === METAL_DECK_CLASS && (!wanted || wanted.has(s.id)) ? decks.get(s.id) : undefined;
    return deck ? [checkOne(deck, deckSpans(deck, frame.beamsByLevel.get(deck.levelId) ?? []), units)] : [];
  });
}
