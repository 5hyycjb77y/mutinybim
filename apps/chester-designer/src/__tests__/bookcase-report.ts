// Synthetic bookcases-travel.mts output. A2's video timeline omits the book leaf.
export function savedSlides() {
  const slide = (mark: string, y: number) => ({
    mark, world: { x: 0, y }, travelMm: 1365.3,
    parkedToClosed: { state: "clear", clearBeforeMm: 1365.3, firstContactMm: null, contacts: [], unresolved: [] },
    fix_plug: { state: "blocked", clearBeforeMm: 500, firstContactMm: null, unresolved: ["other"],
      contacts: [{ obstacle: "Plug", obstacleId: "plug", enterMm: 600, exitMm: 700 }] },
    overTravel: { state: "blocked" },
  });
  return {
    bookcaseCardBasis: { version: 1, openingMm: 1320.8, frontWallIn: 56, backWallIn: 56,
      depthIn: 8.5, tvWidthIn: 54.5, bookWidthIn: 53.25, heightIn: 92.5 },
    options: [{ key: "A2", movers: [slide("BC-A2-TV", 1), slide("BC-A2-BOOK", -1)] }],
    frames: [{ key: "A2", frames: [0, 0.5, 1, 0.5, 0].map((s, i) => ({
      i, s, moves: [{ partId: "part-bc-a2-front", dx: 0, dy: 1365.3 * s }], contacts: [],
    })) }],
  };
}
