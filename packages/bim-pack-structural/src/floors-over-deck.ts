// SPDX-License-Identifier: Apache-2.0
import { simplePolygonOverlapAreaMm2 } from "@permitzip/bim-kernel";
import type { Vec2 } from "@permitzip/bim-kernel/types";

/** An outline on a level, mm. */
interface PlanArea {
  readonly levelId: string;
  readonly outline: readonly Vec2[];
}
export interface FloorOver<F> {
  readonly floor: F;
  /** The part of the deck it covers, 0 to 1. */
  readonly share: number;
}
interface Box { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number }

/** Below this share two floors only meet at an edge. Above its opposite, one covers the other. */
const SLIVER = 0.01;

function boxOf(points: Iterable<Vec2>): Box {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of points) [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
  return { x0, y0, x1, y1 };
}

/**
 * Whether these floors, alone or together, cover the deck. Where floors lap each other the lap is taken off once per pair,
 * so the answer never claims more cover than there is. Sorted by their left side, so a floor meets only those beside it.
 */
export function coversAll(deck: PlanArea, over: readonly FloorOver<PlanArea>[]): boolean {
  if (over.some(({ share }) => share >= 1 - SLIVER)) return true;
  let share = over.reduce((sum, o) => sum + o.share, 0);
  if (share < 1 - SLIVER) return false;
  const deckArea = simplePolygonOverlapAreaMm2(deck.outline, deck.outline);
  const sorted = over.map(({ floor }) => ({ outline: floor.outline, box: boxOf(floor.outline) })).sort((a, b) => a.box.x0 - b.box.x0);
  for (const [i, a] of sorted.entries()) {
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j];
      if (!b || b.box.x0 >= a.box.x1) break;
      share -= simplePolygonOverlapAreaMm2(a.outline, b.outline) / deckArea;
      if (share < 1 - SLIVER) return false;
    }
  }
  return true;
}

interface Square<D> { readonly x: number; readonly y: number; readonly decks: D[] }

/**
 * The decks of one level, by the grid squares they touch. The square's side is the root mean square of the decks' sizes,
 * so the decks fill at most nine squares each on average, however far apart they stand and however large one of them is.
 */
function decksBySquare<D extends PlanArea>(decks: readonly D[]): (floor: Box) => Set<D> {
  const boxes = decks.map((deck) => ({ deck, box: boxOf(deck.outline) }));
  const side = Math.max(1, Math.sqrt(boxes.reduce((sum, { box }) => sum + Math.max(box.x1 - box.x0, box.y1 - box.y0) ** 2, 0) / decks.length));
  const spanOf = (box: Box): Box => ({ x0: Math.floor(box.x0 / side), y0: Math.floor(box.y0 / side), x1: Math.floor(box.x1 / side), y1: Math.floor(box.y1 / side) });
  const squares = new Map<string, Square<D>>();
  for (const { deck, box } of boxes) {
    const span = spanOf(box);
    for (let x = span.x0; x <= span.x1; x++) {
      for (let y = span.y0; y <= span.y1; y++) {
        const square = squares.get(`${x},${y}`);
        if (square) square.decks.push(deck);
        else squares.set(`${x},${y}`, { x, y, decks: [deck] });
      }
    }
  }
  return (floor) => {
    const span = spanOf(floor);
    const near = new Set<D>();
    // A floor far larger than the decks looks at the squares that hold one, not at every square under it.
    if ((span.x1 - span.x0 + 1) * (span.y1 - span.y0 + 1) > squares.size) {
      for (const { x, y, decks: here } of squares.values()) if (x >= span.x0 && x <= span.x1 && y >= span.y0 && y <= span.y1) for (const deck of here) near.add(deck);
      return near;
    }
    for (let x = span.x0; x <= span.x1; x++) for (let y = span.y0; y <= span.y1; y++) for (const deck of squares.get(`${x},${y}`)?.decks ?? []) near.add(deck);
    return near;
  };
}

/**
 * The floors covering each deck, on its level. Only floors that share a grid square with a deck are measured against it,
 * so floors aren't compared pair by pair. Decks with nothing over them are left out.
 */
export function floorsOverDecks<D extends PlanArea, F extends PlanArea>(decks: readonly D[], floors: readonly F[]): Map<D, FloorOver<F>[]> {
  const out = new Map<D, FloorOver<F>[]>();
  const floorsByLevel = Map.groupBy(floors, (floor) => floor.levelId);
  for (const [levelId, here] of Map.groupBy(decks, (deck) => deck.levelId)) {
    const onLevel = floorsByLevel.get(levelId);
    if (!onLevel) continue;
    const decksNear = decksBySquare(here);
    for (const floor of onLevel) {
      for (const deck of decksNear(boxOf(floor.outline))) {
        const shared = simplePolygonOverlapAreaMm2(deck.outline, floor.outline);
        const share = shared > 0 ? shared / simplePolygonOverlapAreaMm2(deck.outline, deck.outline) : 0;
        if (share <= SLIVER) continue;
        const list = out.get(deck);
        if (list) list.push({ floor, share });
        else out.set(deck, [{ floor, share }]);
      }
    }
  }
  return out;
}
