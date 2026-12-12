import { offset, overlaps, rectangle, snap, twist, wallShape } from "../furnish-geometry";

const origin = { x: 0, y: 0 };
const piece = { at: { x: 1.4, y: .58 }, turn: 0, width: 1, depth: .6 };
const wall = { from: origin, to: { x: 4, y: 0 }, thickness: .1 };

it("snaps either side of a finite wall, accounts for turn and never jumps over a slit", () => {
  expect(snap(piece, [wall], []).at.y).toBeCloseTo(.552);
  const turned = { ...piece, at: { x: .5, y: -.37 }, turn: 90 };
  expect(snap(turned, [wall], []).at.y).toBeCloseTo(-.352);
  const slit = { ...wall, from: { x: 1.41, y: 0 } };
  expect(snap(piece, [slit, { ...wall, to: { x: 1.39, y: 0 } }], []).guide).toBe("free");
  const angle = 32;
  const slanted = { ...wall, to: offset(origin, 4, 0, angle) };
  const rotated = { ...piece, turn: angle, at: offset(origin, 1.4, .58, angle) };
  const s = snap(rotated, [slanted], []);
  expect(s.guide).toBe("wall");
  expect(overlaps(rectangle({ ...rotated, at: s.at }), rectangle(wallShape(slanted)))).toBe(false);
});

it("uses a rotated rug's own grid and leaves points off the rug alone", () => {
  const rug = { at: { x: .14, y: .11 }, turn: 40, width: 1.8, depth: 2.3 };
  const s = snap({ ...piece, at: offset(rug.at, .231, -.46, 40) }, [], [rug]);
  expect(s.guide).toBe("rug grid");
  expect(s.at.x).toBeCloseTo(offset(rug.at, .2, -.5, 40).x);
  expect(s.at.y).toBeCloseTo(offset(rug.at, .2, -.5, 40).y);
  expect(snap({ ...piece, at: offset(rug.at, 1.3, .1, 40) }, [], [rug]).guide).toBe("free");
});

it("converts screen twist into model degrees even across the angle wrap", () => {
  expect(twist([origin, { x: 1, y: 0 }], [origin, { x: 0, y: 1 }])).toBe(-90);
  expect(twist([origin, { x: -10, y: 1 }], [origin, { x: -10, y: -1 }])).toBeCloseTo(-11.421, 2);
});
