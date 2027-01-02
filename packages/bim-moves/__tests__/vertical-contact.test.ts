/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
// @mutinybim-bare-kernel — declared motion must work without any installed trade.
import { qty, measure, type InUnit } from "@permitzip/bim-units";
import { checkVerticalContact, checkMeasuredVerticalContact, type VerticalContactInput } from "../src";

const freight = {
  motion: "vertical-minimum-jerk", contact: "unrestrained-on-level-deck",
  riseM: 0.956, durationS: 0.75, massKg: [75, 75], gravityMPerS2: [9.80665, 9.80665],
} as const satisfies VerticalContactInput;

function bounds(q: VerticalContactInput) {
  const a = checkVerticalContact(q);
  if ("reason" in a) throw new Error(a.reason);
  return a;
}

function encloses(band: readonly [number, number], value: number) {
  expect(band[0]).toBeLessThanOrEqual(value);
  expect(band[1]).toBeGreaterThanOrEqual(value);
}

test("a freight crate needs a pull between two positive 60 Hz samples", () => {
  // Evaluate the original polynomial at the 46 display ticks, endpoints included.
  const samples = Array.from({ length: 46 }, (_, i) => {
    const u = i / 45;
    return 75 * (9.80665 + 0.956 * (60 * u - 180 * u ** 2 + 120 * u ** 3) / 0.75 ** 2);
  });
  expect(Math.min(...samples)).toBeCloseTo(1.12289266118, 9);
  const a = bounds(freight);
  expect(a.verdict).toBe("not_kept");
  encloses(a.atSeconds, 0.5915063509461097);
  encloses(a.minimumRequiredN, -0.430393127043);
  expect(a.minimumRequiredN[1]).toBeLessThan(0);
  expect(a.minimumRequiredN[1] - a.minimumRequiredN[0]).toBeLessThan(1e-9);
});

const gravity = [9.77723005, 9.83606995] as const;
test("gravity uncertainty straddles zero and the prior answer stays independent", () => {
  const g: [number, number] = [...gravity];
  const q = { ...freight, gravityMPerS2: g };
  const a = bounds(q);
  g[0] = g[1];
  expect(bounds(q).verdict).toBe("kept");
  expect(a.verdict).toBe("not_proven");
  expect(a.minimumRequiredN[0]).toBeCloseTo(-2.636889377, 8);
  expect(a.minimumRequiredN[1]).toBeCloseTo(1.776103123, 8);
});

test.each([1.2, 0.6])("a pallet over a %s s stroke has its worst demand early on descent", durationS => {
  const q = { ...freight, massKg: [160, 240], gravityMPerS2: gravity, durationS } as const;
  const up = bounds({ ...q, riseM: 1.2 }), down = bounds({ ...q, riseM: -1.2 });
  expect(up.verdict).toBe(durationS === 1.2 ? "kept" : "not_kept");
  expect(down.verdict).toBe(up.verdict);
  expect(down.minimumRequiredN).toEqual(up.minimumRequiredN);
  encloses(up.atSeconds, 0.7886751345948129 * durationS);
  encloses(down.atSeconds, 0.2113248654051871 * durationS);
  expect(down.atSeconds[1]).toBeLessThan(durationS / 2);
  expect(up.atSeconds[0]).toBeGreaterThan(durationS / 2);
  const corners = q.massKg.flatMap(m => gravity.map(g => m * (g - 1.2 * 10 / Math.sqrt(3) / durationS ** 2)));
  for (const n of corners) encloses(up.minimumRequiredN, n);
  expect(up.minimumRequiredN[0]).toBeCloseTo(Math.min(...corners), 8);
  expect(up.minimumRequiredN[1]).toBeCloseTo(Math.max(...corners), 8);
});

test("roundoff around zero and mixed load cases cannot certify retention or loss", () => {
  const g = 10 / Math.sqrt(3);
  const q = { ...freight, durationS: 1, riseM: 1, massKg: [20, 80] } as const;
  const edge = bounds({ ...q, gravityMPerS2: [g, g] });
  expect(edge.verdict).toBe("not_proven");
  encloses(edge.minimumRequiredN, 0);
  const a = bounds({ ...q, gravityMPerS2: [5, 6] });
  expect(a.verdict).toBe("not_proven");
  encloses(a.minimumRequiredN, 80 * (5 - g));
  encloses(a.minimumRequiredN, 80 * (6 - g));
});

test("extreme finite inputs cannot turn an unbounded calculation into a verdict", () => {
  expect(checkVerticalContact({ ...freight, durationS: Number.MIN_VALUE })).toEqual({
    verdict: "not_proven", reason: "numeric_range", minimumRequiredN: null, atSeconds: null,
  });
  const long = bounds({ ...freight, riseM: 1e300, durationS: 1e155 });
  expect(long.verdict).toBe("kept");
  encloses(long.minimumRequiredN, 75 * (9.80665 - 1e-10 * 10 / Math.sqrt(3)));
});

test("refuse undeclared contact, unsupported motion and malformed or nonphysical data", () => {
  let reads = 0;
  const bad: unknown[] = [
    null, {}, { ...freight, get riseM() { reads++; return 1; } },
    ...[
      { contact: undefined }, { contact: "tied" }, { motion: "constant-speed" }, { sidewaysM: 1 },
      { riseM: NaN }, { riseM: 0 }, { durationS: 0 }, { durationS: -1 }, { durationS: Infinity },
      { massKg: [1] }, { massKg: [2, 1] }, { massKg: [0, 1] }, { massKg: [1, ,] },
      { gravityMPerS2: [0, 1] }, { gravityMPerS2: [9, Infinity] }, { gravityMPerS2: ["9", 10] },
    ].map(change => ({ ...freight, ...change })),
  ];
  for (const q of bad) expect(checkVerticalContact(q as VerticalContactInput)).toEqual({
    verdict: "not_proven", reason: "invalid_declaration", minimumRequiredN: null, atSeconds: null,
  });
  expect(reads).toBe(0);
});

test("gravity accepts acceleration quantities and coherent unit readings", () => {
  const g = qty("acceleration", 9.80665, "m/s2");
  expect(bounds({ ...freight, gravityMPerS2: [g, 9.80665 as InUnit<"m/s2">] })).toEqual(bounds(freight));
  const mass = qty("mass", 10, "kg");
  const time = qty("time", 10, "s");
  // @ts-expect-error A mass cannot serve as the lower acceleration.
  const wrongMass: VerticalContactInput["gravityMPerS2"] = [mass, g];
  // @ts-expect-error Time cannot serve as the upper acceleration.
  const wrongTime: VerticalContactInput["gravityMPerS2"] = [g, time];
  // @ts-expect-error A unit-tagged velocity is not acceleration.
  const wrongUnit: VerticalContactInput["gravityMPerS2"] = [g, 10 as InUnit<"m/s">];
  // Brands erase to numbers, so the wire reader must refuse all three.
  for (const gravity of [wrongMass, wrongTime, wrongUnit]) {
    expect(checkMeasuredVerticalContact({ ...wire, gravity })).toMatchObject({ reason: "invalid_declaration" });
  }
});

const testMass = measure("mass", 75, "kg");
const acceleration = measure("acceleration", 9.80665, "m/s2");
const wire = {
  motion: freight.motion, contact: freight.contact,
  rise: measure("length", 0.956, "m"), duration: measure("time", 0.75, "s"),
  mass: [testMass, testMass], gravity: [acceleration, acceleration],
};

test("serialized strokes require the correct dimension at every endpoint", () => {
  const read = (input: unknown) => checkMeasuredVerticalContact(JSON.parse(JSON.stringify(input)));
  expect(read(wire)).toEqual(bounds(freight));
  expect(read({ ...wire, gravity: gravity.map(g => measure("acceleration", g, "m/s2")) }))
    .toEqual(bounds({ ...freight, gravityMPerS2: gravity }));
  for (const change of [
    { rise: testMass }, { duration: wire.rise }, { mass: [acceleration, testMass] }, { mass: [testMass, wire.duration] },
    { gravity: [testMass, acceleration] }, { gravity: [acceleration, wire.duration] }, { gravity: [acceleration, 10] },
    { gravity: [acceleration, { ...acceleration, unit: "kg" }] }, { gravity: [acceleration] },
    { gravity: [acceleration, { kind: "acceleration", value: "10" }] }, { duration: null },
    { motion: "interrupted" }, { interruptedAtS: 0.2 }, { revision: 1 },
  ]) {
    expect(read({ ...wire, ...change })).toEqual({
      verdict: "not_proven", reason: "invalid_declaration", minimumRequiredN: null, atSeconds: null,
    });
  }
  let reads = 0;
  const getter = { kind: "acceleration", get value() { reads++; return 10; } };
  expect(checkMeasuredVerticalContact({ ...wire, gravity: [getter, getter] })).toMatchObject({ reason: "invalid_declaration" });
  expect(reads).toBe(0);
});
