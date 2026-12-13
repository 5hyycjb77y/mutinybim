/** @jest-environment node */
import { certifiableBy, classOf, MECHANISMS, needs, phaseTable, type Capability, type MechClass } from "../catalog";

const count = <T extends string>(xs: T[]) => xs.reduce<Record<string, number>>((o, x) => ({ ...o, [x]: (o[x] ?? 0) + 1 }), {});

it("parses all 360 rows with no markdown escapes left", () => {
  expect(MECHANISMS).toHaveLength(360);
  expect(MECHANISMS.map((m) => m.id)).toEqual(Array.from({ length: 360 }, (_, i) => `M${String(i + 1).padStart(3, "0")}`));
  for (const m of MECHANISMS) {
    expect(JSON.stringify(m)).not.toContain("\\\\");
    expect(m.source).toMatch(/^https:\/\/[a-z0-9.-]+\//);
    expect(Number.isInteger(m.dof)).toBe(true);
  }
  // Neon's code frequencies.
  expect(count(MECHANISMS.flatMap((m) => m.pairs))).toEqual({
    R: 297, STOP: 278, P: 215, FRIC: 145, ROLL: 126, GEAR: 109, WRAP: 89, SPRING: 88, CAM: 56, FLEX: 44, WEIGHT: 31, H: 25, S: 7, E: 4, C: 3,
  });
  expect(MECHANISMS.filter((m) => m.envelopeOverride).map((m) => m.id)).toEqual(
    ["M006", "M007", "M011", "M043", "M048", "M067", "M069", "M115", "M130", "M165", "M314"]);
});

it("reproduces Neon's 41 / 91 / 184 / 44 split from the rules, row by row", () => {
  const mismatches = MECHANISMS.filter((m) => classOf(m) !== m.class).map((m) => `${m.id}: stated ${m.class}, derived ${classOf(m)}`);
  console.log(JSON.stringify({ classMismatches: mismatches }));
  expect(mismatches).toEqual([]);
  expect(count(MECHANISMS.map((m) => classOf(m)))).toEqual({ NOW: 41, CHAIN: 91, CONTACT: 184, FLEX: 44 } satisfies Record<MechClass, number>);
  // Strict kinematic pairs, no envelope overrides: 30 / 92 / 194 / 44.
  expect(count(MECHANISMS.map((m) => classOf(m, false)))).toEqual({ NOW: 30, CHAIN: 92, CONTACT: 194, FLEX: 44 });
});

it("today: 41 certifiable, and each blocked row says what it still needs", () => {
  const now = certifiableBy([]);
  expect(now.certifiable).toHaveLength(41);
  expect(now.blocked).toHaveLength(319);
  const door = now.blocked.find((b) => b.mechanism.id === "M013")!; // accordion patio door
  expect(door.stillNeeds.sort()).toEqual(["CHAIN", "ROLL"]);
  expect(now.blocked.filter((b) => b.stillNeeds.includes("CHAIN"))).toHaveLength(310);
});

it("reproduces Neon's phase table and the unlock lenses", () => {
  const table = phaseTable();
  console.log(JSON.stringify({ phases: table }));
  expect(table.map((p) => p.cumulative)).toEqual([41, 132, 160, 207, 265, 316, 360]);
  // Alternative orders Neon notes: ROLL before GEAR → 162; CAM before WRAP → 244.
  expect(phaseTable([null, "CHAIN", "ROLL"]).at(-1)!.cumulative).toBe(162);
  expect(phaseTable([null, "CHAIN", "GEAR", "ROLL", "CAM"]).at(-1)!.cumulative).toBe(244);
  // Lens 1 (standalone from NOW) and lens 2 (marginal after CHAIN).
  const alone = (c: Capability) => MECHANISMS.filter((m) => { const n = needs(m); return n.size === 1 && n.has(c); }).length;
  const postChain = (c: Capability) => certifiableBy(["CHAIN", c]).certifiable.length - certifiableBy(["CHAIN"]).certifiable.length;
  expect({ CHAIN: alone("CHAIN"), GEAR: alone("GEAR"), ROLL: alone("ROLL"), CAM: alone("CAM"), WRAP: alone("WRAP"), FLEX: alone("FLEX") })
    .toEqual({ CHAIN: 91, GEAR: 0, ROLL: 4, CAM: 0, WRAP: 0, FLEX: 5 });
  expect({ GEAR: postChain("GEAR"), ROLL: postChain("ROLL"), CAM: postChain("CAM"), WRAP: postChain("WRAP"), FLEX: postChain("FLEX") })
    .toEqual({ GEAR: 28, ROLL: 30, CAM: 18, WRAP: 9, FLEX: 15 });
});

it("flags source quality per row", () => {
  const q = count(MECHANISMS.map((m) => m.sourceQuality));
  console.log(JSON.stringify({ sourceQuality: q }));
  expect(q).toEqual({ wikipedia: 151, "standards-storefront": 86, government: 55, other: 68 });
});
