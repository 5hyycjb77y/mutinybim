// SPDX-License-Identifier: Apache-2.0
import { boot, House, partTypeFor } from "../house";
import { blankKitchen } from "./kitchen-compare-fixture";
import { changeChecks } from "../change-checks";
import { seedMap } from "../circuits";

beforeAll(async () => { await boot(); });
const map = seedMap([], 100);
const level = { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 };

test("missing evidence is not a pass; an estimate can exceed service even when incomplete", () => {
  const model = blankKitchen(), m = seedMap([], 100);
  m.panel.serviceA = 400;
  delete m.devices.find(d => d.kind === "heat-pump")!.mca;
  const base = changeChecks(model, m);
  expect(base.Clearances.status).toBe("Not checked");
  expect(base.Ceiling.status).toBe("Not checked");
  expect(base["House load"].status).toBe("Review");
  m.devices.find(d => d.kind === "heat-pump")!.mca = 12;
  expect(changeChecks(model, m)["House load"].status).toBe("Within estimate");
  m.panel.serviceA = 100;
  m.devices.push({ id: "extra", kind: "range", room: "Kitchen", breaker: null, from: "model", watts: 60000 });
  expect(changeChecks(model, m)["House load"].status).toBe("Over");
  m.house.livingM2 = 0;
  expect(changeChecks(model, m)["House load"].status).toBe("Not checked");
});

test("ceiling has no confirmed limit, then an upper floor allows it, then a lower floor flags it", () => {
  function state(limit?: number) {
    const h = new House(blankKitchen());
    const found = h.run([level, { type: "create_ceiling", ceilings: [{
      ceilingId: "ceil", levelId: "L1", heightMm: 2600,
      outline: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 3000 }, { x: 0, y: 3000 }],
    }] }, ...(limit ? [{ ...level, levelId: "L2", name: "Upper", elevationMm: limit }] : [])]);
    if ("error" in found) throw new Error(found.error);
    return changeChecks(found.state, map).Ceiling;
  }
  expect(state().status).toBe("Review");
  expect(state(3000).status).toBe("No flags");
  expect(state(2450).touched?.has("ceil")).toBe(true);
});

test("parked native pieces move into a clash and back out", () => {
  const h = new House(blankKitchen());
  expect(h.apply([level], "setup").ok).toBe(true);
  const box = partTypeFor("Probe", "box", .5, .5, 1, .9);
  const a = h.place(box, { x: 0, y: 0 });
  const b = h.place(box, { x: 3, y: 0 });
  expect(a.ok && b.ok).toBe(true);
  const check = () => changeChecks(h.raw, map).Clearances;
  expect(check().status).toBe("No flags");
  const move = (x: number) => h.apply(h.moveCommands(b.id!, { x, y: 0 }), "move", [b.id!], { force: true });
  expect(move(.1).ok).toBe(true);
  expect(check().status).toBe("Flagged");
  expect(check().touched?.has(a.id!)).toBe(true);
  expect(move(3).ok).toBe(true);
  expect(check().status).toBe("No flags");
});

// R5 found that mapped baseboards could silently mask a negative estimate.
test.each([-100, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, Number.NaN])(
  "reject invalid heat density %s only while the estimate uses it", density => {
    const m = seedMap([], 100);
    m.panel.serviceA = 400;
    const status = () => changeChecks(blankKitchen(), m)["House load"].status;
    const mapped = status();
    m.house.heatWPerM2 = density;
    expect(status()).toBe(mapped);
    m.house.heatAllMapped = false;
    expect(status()).toBe("Not checked");
    m.house.heatWPerM2 = 0;
    expect(status()).toBe("Within estimate");
  },
);
