// SPDX-License-Identifier: Apache-2.0
import { pointSegmentDistanceMm } from "@permitzip/bim-kernel";
import type { ModelState, Vec2 } from "@permitzip/bim-kernel/types";
import { psfText } from "./deck-check";
import { coversAll, floorsOverDecks, type FloorOver } from "./floors-over-deck";
import type { Frame, FrameDeck, UnspannedFloor } from "./frame";
import { liveLoadRate } from "./live-loads";
import { STEEL_DECK_SDI_CATALOG, STEEL_DECK_SDI_PROFILES, type SteelDeckProfile } from "./steel-deck-sdi";
import { extendChain } from "./support-chain";

/**
 * Floor weight the load path leaves out, or may count twice, said in words. Nothing here changes a load or works a
 * weight out from a thickness, and nothing here decides which value should hold the concrete on a metal deck.
 *
 * What it can't know: whether a deck carries concrete at all, since a bare deck states none. So it speaks only for the
 * profiles the composite deck check takes (`STEEL_DECK_SDI_PROFILES`), says "any concrete", and stays quiet for a profile
 * of any other name. A heavy superimposed dead load could hold the concrete, so it stays quiet for that too.
 */

/** The least cover over the ribs and the lightest concrete the composite deck check takes. */
const LEAST_COVER_IN = 2;
const LIGHTEST_CONCRETE_PCF = 90;

/** The lightest concrete a composite deck can hold, psf: a bar for the message below, never a load. */
export function leastConcretePsf(profile: SteelDeckProfile): number {
  const ribs = Object.values(STEEL_DECK_SDI_CATALOG[profile]).map((d) => d.flute_fill_ratio * d.rib_depth_in);
  return (LIGHTEST_CONCRETE_PCF * (LEAST_COVER_IN + Math.min(...ribs))) / 12;
}

function compositeProfile(deck: FrameDeck): SteelDeckProfile | undefined {
  const name = deck.profile?.replace(/\s+/g, "").toUpperCase();
  return STEEL_DECK_SDI_PROFILES.find((p) => p === name);
}

const statedDeadPsf = (deck: FrameDeck): number => (deck.selfWeightPsf ?? 0) + (deck.superimposedDeadPsf ?? 0);

/** The corners of an outline to the millimetre, without points that lie on a straight side, so the same floor drawn twice reads the same. */
function cornersKey(outline: readonly Vec2[]): string {
  const points = outline.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
  // The lowest point of the leftmost ones is always a true corner.
  const start = points.reduce((best, p, i) => { const b = points[best]; return b && (p.x < b.x || (p.x === b.x && p.y < b.y)) ? i : best; }, 0);
  const ring = [...points.slice(start), ...points.slice(0, start)];
  const kept: Vec2[] = [];
  ring.forEach((p, i) => {
    const before = kept.at(-1);
    const after = ring[(i + 1) % ring.length];
    if (!before || !after || pointSegmentDistanceMm(p, before, after) >= 1) kept.push(p);
  });
  return kept.map((p) => `${p.x},${p.y}`).sort().join(" ");
}

/** Floors on one level with the same corners. One pass and a map, so a floor meets only those on its own spot. */
function floorsBySpot(decks: readonly FrameDeck[]): Map<string, FrameDeck[]> {
  const spots = new Map<string, FrameDeck[]>();
  for (const deck of decks) {
    const key = `${deck.levelId}|${cornersKey(deck.outline)}`;
    const here = spots.get(key);
    if (here) here.push(deck);
    else spots.set(key, [deck]);
  }
  return spots;
}

/** Whether two floors ever stand together: not in phases that never meet, and not in separate structures. */
function standTogether(model: ModelState, a: Topping, b: Topping): boolean {
  const chain = extendChain(model, a.id);
  return chain !== null && extendChain(model, b.id, chain) !== null;
}

/** A floor whose stated weight could be the concrete on a deck. One with no span direction has its own message, which puts its weight in. */
type Topping = FrameDeck | UnspannedFloor;
const toppingPsf = (floor: Topping): number => ("spanDirectionDeg" in floor ? statedDeadPsf(floor) : floor.selfWeightPsf);

/** The composite decks whose stated dead load is too little to include concrete, each with the least that could. */
function bareCompositeDecks(frame: Frame): Map<FrameDeck, { readonly profile: SteelDeckProfile; readonly least: number }> {
  const out = new Map<FrameDeck, { readonly profile: SteelDeckProfile; readonly least: number }>();
  for (const deck of frame.decks) {
    const profile = compositeProfile(deck);
    // A blank self-weight has its own message. A roof deck is bare by its class, unless it is stated to hold a slab.
    if (!profile || deck.selfWeightPsf === null || (deck.classId === "struct.roof_deck" && !deck.slabOnDeck)) continue;
    const least = leastConcretePsf(profile);
    if (statedDeadPsf(deck) < least) out.set(deck, { profile, least });
  }
  return out;
}

function concreteLeftOut(deck: FrameDeck, profile: SteelDeckProfile, over: readonly FloorOver<Topping>[]): string | null {
  // The concrete may be a floor of its own, lying over one deck or many, or poured in parts.
  if (coversAll(deck, over)) return null;
  const counted = `${psfText(deck.selfWeightPsf ?? 0)} self-weight${deck.superimposedDeadPsf === null ? "" : ` and ${psfText(deck.superimposedDeadPsf)} superimposed dead load`}`;
  const short = `${deck.label} is on ${profile} composite deck and counts ${counted}, too little to include concrete.`;
  if (over.length > 0) {
    const named = over.slice(0, 3).map((o) => o.floor.label).join(", ");
    const names = over.length > 3 ? `${named} and ${over.length - 3} more` : named;
    return `${short} Part of it is covered by ${names}, which ${over.length > 1 ? "state" : "states"} enough weight to be its concrete. Any other concrete on it isn't in the beam, column or footing loads. Check what ${names} ${over.length > 1 ? "include" : "includes"} before adding weight here, or concrete may count twice.`;
  }
  const missing = `${short} Any concrete on it isn't in the beam, column or footing loads.`;
  return deck.slabOnDeck
    ? `${missing} State the deck and concrete together as its self-weight.`
    : `${missing} To count it, replace this deck with one arch.slab: On metal deck set to yes, the same span direction and use, and the deck, concrete and other dead load together as its self-weight.`;
}

/** Every floor whose stated weight or use leaves a load out of the path, or may put one in twice. */
export function floorWeightGaps(model: ModelState, frame: Frame): string[] {
  const out: string[] = [];
  // With no beam on its level, a span direction would change nothing.
  const unspanned = frame.unspannedFloors.filter((floor) => frame.beamsByLevel.has(floor.levelId));
  const bare = bareCompositeDecks(frame);
  if (bare.size > 0) {
    const lightest = Math.min(...STEEL_DECK_SDI_PROFILES.map(leastConcretePsf));
    const toppings: Topping[] = [...frame.decks, ...unspanned].filter((floor) => toppingPsf(floor) >= lightest);
    const over = floorsOverDecks([...bare.keys()], toppings);
    for (const [deck, { profile, least }] of bare) {
      const gap = concreteLeftOut(deck, profile, (over.get(deck) ?? []).filter(({ floor }) => floor.id !== deck.id && toppingPsf(floor) >= least && standTogether(model, deck, floor)));
      if (gap) out.push(gap);
    }
  }
  for (const here of floorsBySpot(frame.decks).values()) {
    if (here.length < 2) continue;
    const used = here.filter((d) => d.useId !== null && liveLoadRate(d.useId) !== null);
    used.forEach((deck, i) => {
      const first = used.slice(0, i).find((d) => standTogether(model, d, deck));
      if (first) out.push(`${first.label} and ${deck.label} cover the same area on one level and both state a use, so live load there may be counted twice. If they are one floor, enter it as one element.`);
    });
  }
  for (const floor of unspanned) {
    out.push(`${floor.label} states a self-weight of ${psfText(floor.selfWeightPsf)} but has no span direction, so no beam, column or footing gets it. Set its span direction if beams carry it, or state that it is on grade.`);
  }
  return out;
}
