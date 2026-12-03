/** @jest-environment node */
import { PACK_READ_POINT, runPackCalc } from "@permitzip/bim-pack";
import { screenConductorCandidates, evaluateSupplyMargins } from "@permitzip/bim-pack-security";
import { enabled } from "./fixtures/assessment";
import { specimen } from "./fixtures/studio";
const source = "Fictional reviewed arithmetic fixture";
const table = {
  source,
  assumptions: "Fictional model resistance at an explicitly fixed condition.",
  reviewed: true,
  candidates: [{
    id: "Large",
    area_mm2: 3,
    resistance_ohm_per_km: 2
  }, {
    id: "Small",
    area_mm2: 1,
    resistance_ohm_per_km: 8
  }, {
    id: "Mid",
    area_mm2: 2,
    resistance_ohm_per_km: 4
  }]
};
export const example = {
  length_m: 125,
  length_convention: "one_way",
  steady_a: 2,
  peak_inrush_a: 4,
  supply_v: 20,
  minimum_steady_v: 18,
  minimum_inrush_v: 16,
  table
};
test("screening selects the smallest supplied area meeting both thresholds, including exact equality", () => {
  const result = screenConductorCandidates(example);
  expect(result).toMatchObject({
    status: "pass",
    selected: "Mid",
    review: "licensed_review_required",
    inputs: example,
    candidates: [{
      id: "Small",
      status: "fail"
    }, {
      id: "Mid",
      loop_ohm: 1,
      steady: {
        drop_v: 2,
        terminal_v: 18,
        margin_v: 0
      },
      inrush: {
        drop_v: 4,
        terminal_v: 16,
        margin_v: 0
      }
    }, {
      id: "Large",
      status: "pass"
    }]
  });
  const loop = screenConductorCandidates({
    ...example,
    length_convention: "loop",
    length_m: 250
  });
  expect(loop).toMatchObject({
    selected: "Mid",
    candidates: result.status === "could_not_verify" ? [] : result.candidates
  });
  const read = enabled.items(PACK_READ_POINT).find(x => x.id === "security.conductor_screen")!;
  expect(read.run(specimen(), example)).toEqual(result);
  expect(screenConductorCandidates({
    ...example,
    maximum_inrush_drop_v: 1
  })).toMatchObject({
    status: "fail",
    selected: null
  });
});
test("missing, unreviewed, ambiguous or impossible inputs have distinct outcomes", () => {
  for (const overrides of [{
    length_convention: undefined
  }, {
    loop_m: 250
  }, {
    peak_inrush_a: 1
  }, {
    table: {
      ...table,
      reviewed: false
    }
  }, {
    table: {
      ...table,
      source: ""
    }
  }, {
    table: {
      ...table,
      candidates: [table.candidates[0], table.candidates[0]]
    }
  }]) {
    expect(screenConductorCandidates({
      ...example,
      ...overrides
    })).toMatchObject({
      status: "could_not_verify",
      reasons: expect.any(Array)
    });
  }
  expect(screenConductorCandidates({
    ...example,
    minimum_steady_v: 25
  })).toMatchObject({
    status: "fail",
    selected: null
  });
});
test("supply and standby checks model coincident current, independent capacity limits and disjoint battery periods", () => {
  const inputs = {
    source,
    loads: [{
      quantity: 2,
      standby_a: 0.5,
      active_a: 2,
      inrush_a: 3
    }],
    standby_h: 3,
    active_h: 0.5,
    reserve_factor: 2,
    available_ah: 10,
    steady_capacity_a: 4,
    peak_capacity_a: 5
  };
  const result = evaluateSupplyMargins(inputs);
  expect(result).toMatchObject({
    status: "fail",
    detail: {
      standby_a: 1,
      active_a: 4,
      peak_a: 6,
      required_ah: 10,
      margin_ah: 0,
      steady_margin_a: 0,
      peak_margin_a: -1
    }
  });
  expect(evaluateSupplyMargins({
    ...inputs,
    peak_capacity_a: 6
  })).toMatchObject({
    status: "pass"
  });
  expect(evaluateSupplyMargins({
    ...inputs,
    source: ""
  })).toMatchObject({
    status: "could_not_verify"
  });
  const native = runPackCalc(enabled, {
    calc: "security.supply_margins",
    inputs
  });
  if (!native.ok) throw new Error(native.reason);
  expect(native.run.detail).toMatchObject({
    status: "fail",
    detail: {
      margin_ah: 0
    }
  });
  expect(native.run.values.map(v => v.unit)).not.toContain("Ah");
});
