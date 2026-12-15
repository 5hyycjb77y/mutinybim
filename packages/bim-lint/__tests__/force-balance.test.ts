// SPDX-License-Identifier: Apache-2.0
import { evaluateForceBalanceCell, FORCE_BALANCE_PRESETS, proveForceBalance, sealForceBalance } from "../src/geometry/force-balance";
import { checkForceBalanceWitness } from "../src/geometry/force-balance-witness";

const { met, short, unknown } = FORCE_BALANCE_PRESETS;
const read = checkForceBalanceWitness;
test("M132: held lip-relative pose alone changes full-box reserve into a witnessed shortfall", () => {
  expect({ ...met, driver: short.driver }).toEqual(short);
  for (const [input, status] of [[met, "met"], [short, "short"], [unknown, "not_proven"]] as const) {
    const receipt = proveForceBalance(input);
    expect(receipt.obstacles.verdict).toBe(status);
    expect(read(receipt)).toEqual({ accepted: true, reason: null });
    expect(receipt.travel.verified).toEqual(status === "met" ? input.driver : null);
  }
  expect(proveForceBalance(met).obstacles.leaves).toHaveLength(4);
  expect(proveForceBalance(short).obstacles.failure).toMatchObject({ cell: [[.04, .04], [0, 0]] });
});

test("closed-form horizontal dead-load moment about hinge (force times perpendicular arm)", () => {
  const horizontal = [[0, 0], [0, 0]] as const;
  const row = evaluateForceBalanceCell({
    ...met, driver: horizontal, deckLengthM: 2, deckComM: 1, lipComM: .5, payloadOffsetM: .25,
    deckWeightN: [100, 100], lipWeightN: [50, 50], payloadN: [20, 20],
    preloadNm: [250, 250], resistanceNm: [2, 2],
  }, horizontal)!;
  // 100*1 + 50*2.5 + 20*.25 + 2 = 232 Nm; spring = 250 Nm at zero deflection.
  expect(row.netNm[0]).toBeLessThanOrEqual(18);
  expect(row.netNm[1]).toBeGreaterThanOrEqual(18);
  expect(row.netNm[1] - row.netNm[0]).toBeLessThan(3e-6);
  expect(row.status).toBe("met");
});

test("unsupported geometry and a cell outside its authored driver do not grant credit", () => {
  const invalid = proveForceBalance({ ...met, driver: [[0.8, 0.9], [0.8, 0.9]] });
  expect(invalid.obstacles.stop).toBe("unsupported_input");
  expect(read(invalid).accepted).toBe(true);
  expect(evaluateForceBalanceCell(met, short.driver)).toBeNull();
});

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
type Receipt = ReturnType<typeof proveForceBalance>;
type Edit = [string, "met" | "short" | "unknown", (t: Mutable<Receipt["travel"]>, o: Mutable<Receipt["obstacles"]>) => void];
const edits: Edit[] = [
  ["request replaced", "met", (t) => { t.requested[0][0] += .01; }],
  ["verified falsely extended", "met", (t) => { t.verified![0][1] += .01; }],
  ["verified withheld", "met", (t) => { t.verified = null; }],
  ["physics preload reduced", "met", (t) => { t.input.preloadNm = [900, 900]; }],
  ["physics stiffness increased", "met", (t) => { t.input.stiffnessNmPerRad = [5000, 5000]; }],
  ["physics payload increased", "met", (t) => { t.input.payloadN = [1500, 1500]; }],
  ["physics moment arm changed", "met", (t) => { t.input.lipComM = 8; }],
  ["physics angle shifted", "met", (t) => { t.input.driver[1] = [0, .1]; t.requested = t.input.driver; t.verified = t.input.driver; }],
  ["coverage omitted", "met", (_t, o) => { o.leaves.pop(); }],
  ["coverage duplicated", "met", (_t, o) => { o.leaves.push(o.leaves[0]!); }],
  ["coverage gap", "met", (_t, o) => { o.leaves[0]!.cell[0][1] -= .01; }],
  ["range claimed tighter", "met", (_t, o) => { o.leaves[0]!.netNm = [123, 124]; }],
  ["threshold relational sign", "met", (_t, o) => { o.rows[0]!.relation = "<="; }],
  ["threshold changed", "met", (t, o) => { t.input.limitNm = 40; o.rows[0]!.limit = 40; }],
  ["failure moved outside domain", "short", (_t, o) => { o.failure!.cell[0] = [.03, .03]; }],
  ["failure witness not a point", "short", (_t, o) => { o.failure!.cell[1] = [0, .001]; }],
  ["failure numeric margin invented", "short", (_t, o) => { o.failure!.netNm = [-1, -.9]; }],
  ["failure from an altered strong spring", "short", (t) => { t.input.preloadNm = [2000, 2000]; }],
  ["unknown called met", "unknown", (t, o) => { o.verdict = o.rows[0]!.status = o.leaves[0]!.status = "met"; o.stop = null; t.verified = t.requested; }],
  ["unknown verified interval invented", "unknown", (t) => { t.verified = t.requested; }],
];
test.each(edits)("re-sealed tamper rejected: %s", (_label, key, edit) => {
  const original = proveForceBalance(FORCE_BALANCE_PRESETS[key]);
  const travel = JSON.parse(JSON.stringify(original.travel));
  const obstacles = JSON.parse(JSON.stringify(original.obstacles));
  edit(travel, obstacles);
  const check = read(sealForceBalance(travel, obstacles));
  expect(check.accepted).toBe(false);
  expect(check.reason).not.toBe("digest");
});

test("stored bounds do not enter the declared digest; prior receipts snapshot the authored input", () => {
  const input: Mutable<typeof met> = JSON.parse(JSON.stringify(met));
  const receipt = proveForceBalance(input);
  input.preloadNm[0] = 0;
  expect(receipt.travel.input.preloadNm).toEqual(met.preloadNm);
  const obstacles: Mutable<Receipt["obstacles"]> = JSON.parse(JSON.stringify(receipt.obstacles));
  obstacles.leaves[0]!.netNm[1] += 1;
  const restated = sealForceBalance(receipt.travel, obstacles);
  expect(restated.digest).toBe(receipt.digest);
  expect(restated.storedDigest).not.toBe(receipt.storedDigest);
  expect(read(restated).accepted).toBe(true);
});
