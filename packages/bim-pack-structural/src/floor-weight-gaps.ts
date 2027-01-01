// SPDX-License-Identifier: Apache-2.0
import type { ModelState } from "@permitzip/bim-kernel/types";
import { psfText } from "./deck-check";
import type { Frame, FrameDeck } from "./frame";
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

/** Floors on one level with the same corners, to the millimetre. One pass and a map, so a floor meets only those on its own spot. */
function floorsBySpot(decks: readonly FrameDeck[]): Map<string, FrameDeck[]> {
  const spots = new Map<string, FrameDeck[]>();
  for (const deck of decks) {
    const key = `${deck.levelId}|${deck.outline.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).sort().join(" ")}`;
    const here = spots.get(key);
    if (here) here.push(deck);
    else spots.set(key, [deck]);
  }
  return spots;
}

/** Whether two floors ever stand together: not in phases that never meet, and not in separate structures. */
function standTogether(model: ModelState, a: FrameDeck, b: FrameDeck): boolean {
  const chain = extendChain(model, a.id);
  return chain !== null && extendChain(model, b.id, chain) !== null;
}

function concreteLeftOut(model: ModelState, deck: FrameDeck, here: readonly FrameDeck[]): string | null {
  const profile = compositeProfile(deck);
  // A blank self-weight has its own message. A roof deck is bare by its class, unless it is stated to hold a slab.
  if (!profile || deck.selfWeightPsf === null || (deck.classId === "struct.roof_deck" && !deck.slabOnDeck)) return null;
  const least = leastConcretePsf(profile);
  if (statedDeadPsf(deck) >= least) return null;
  // The concrete may be a floor of its own on the same spot.
  if (here.some((other) => other !== deck && statedDeadPsf(other) >= least && standTogether(model, deck, other))) return null;
  const counted = `${psfText(deck.selfWeightPsf)} self-weight${deck.superimposedDeadPsf === null ? "" : ` and ${psfText(deck.superimposedDeadPsf)} superimposed dead load`}`;
  const missing = `${deck.label} is on ${profile} composite deck and counts ${counted}, too little to include concrete. Any concrete on it isn't in the beam, column or footing loads.`;
  return deck.slabOnDeck
    ? `${missing} State the deck and concrete together as its self-weight.`
    : `${missing} To count it, replace this deck with one arch.slab: On metal deck set to yes, the same span direction and use, and the deck, concrete and other dead load together as its self-weight.`;
}

/** Every floor whose stated weight or use leaves a load out of the path, or may put one in twice. */
export function floorWeightGaps(model: ModelState, frame: Frame): string[] {
  const out: string[] = [];
  const spots = floorsBySpot(frame.decks);
  for (const here of spots.values()) {
    for (const deck of here) {
      const gap = concreteLeftOut(model, deck, here);
      if (gap) out.push(gap);
    }
    if (here.length < 2) continue;
    const used = here.filter((d) => d.useId !== null && liveLoadRate(d.useId) !== null);
    used.forEach((deck, i) => {
      const first = used.slice(0, i).find((d) => standTogether(model, d, deck));
      if (first) out.push(`${first.label} and ${deck.label} cover the same area on one level and both state a use, so live load there may be counted twice. If they are one floor, enter it as one element.`);
    });
  }
  for (const floor of frame.unspannedFloors) {
    // With no beam on its level, a span direction would change nothing.
    if (!frame.beamsByLevel.has(floor.levelId)) continue;
    out.push(`${floor.label} states a self-weight of ${psfText(floor.selfWeightPsf)} but has no span direction, so no beam, column or footing gets it. Set its span direction if beams carry it.`);
  }
  return out;
}
