/** @jest-environment node */
import { commandSchema } from "@permitzip/bim-kernel";
import { type RuleContext, LINT_RULE_POINT, PackSet, runPackLint, withPackSet } from "@permitzip/bim-pack";
import { enabled, electrical, flags, invalid, obs, openingRecord, safe, sameRevision, save, scene, supply, zone } from "./fixtures/assessment";
test("scoped lint checks abstract safety, declared voltage tolerance, schedule consistency and aggregate N−1", () => {
  const model = save([{
    ...openingRecord,
    safetyModel: invalid,
    zoneId: "missing"
  }, {
    ...supply,
    dropCheck: electrical
  }, {
    ...zone,
    coverage: scene
  }]);
  expect(flags(model)).toEqual(["security.aggregate_coverage", "security.emergency_egress", "security.interlock_integrity", "security.motor_release", "security.schedule_reference", "security.voltage_drop"]);
  expect(runPackLint(model, PackSet.create([])).some(f => f.rule.startsWith("security."))).toBe(false);
  expect(enabled.items(LINT_RULE_POINT).filter(r => r.id.startsWith("security."))).toHaveLength(8);
  const findings = runPackLint(model, enabled).filter(f => f.rule.startsWith("security."));
  expect(findings.every(f => !f.fix && !/path|trace|sequence|pose|angle/i.test(f.message))).toBe(true);
});
test("corrected immutable snapshots at the same revision invalidate diagnostics; fictional drop is 25 percent", () => {
  const bad = save([{
    ...openingRecord,
    safetyModel: invalid
  }, {
    ...supply,
    dropCheck: electrical
  }, zone]);
  expect(flags(sameRevision(bad))).toContain("security.voltage_drop");
  const good = save([{
    ...openingRecord,
    safetyModel: safe
  }, {
    ...supply,
    dropCheck: {
      ...electrical,
      maximum_drop_pct: 25
    }
  }], bad);
  expect(flags(sameRevision(good))).toEqual([]);
  expect(flags(sameRevision(bad))).toContain("security.motor_release");
});
test("a reused rule context with a replacement model snapshot cannot replay a stale failure", () => {
  const bad=save([zone,{...openingRecord,safetyModel:invalid}]);
  const good=save([{...openingRecord,safetyModel:safe}],bad);
  const record=Object.values(bad.elements).find(e=>e.kind==="service_catalog" && e.entry.type==="security.opening")!;
  const rule=enabled.items(LINT_RULE_POINT).find(r=>r.id==="security.motor_release")!;
  const context={model:bad,emit:jest.fn()};
  rule.run(context as unknown as RuleContext,record);
  expect(context.emit).toHaveBeenCalledTimes(1);
  context.model=good;
  rule.run(context as unknown as RuleContext,good.elements[record.id]!);
  expect(context.emit).toHaveBeenCalledTimes(1);
});
test("TR-1 compares a separately supplied logical termination register with the actual referenced device rows", () => {
  const dev = {
    type: "security.device",
    id: "D",
    name: "Fictional endpoint",
    panelId: "P",
    openingId: "O",
    point: "Q"
  };
  const panel = {
    type: "security.panel",
    id: "P",
    name: "Fictional controller",
    supplyId: "S"
  };
  const good = save([supply, zone, {
    ...openingRecord,
    safetyModel: safe
  }, dev, {
    ...panel,
    terminationRegister: [{
      device: "D",
      point: "Q"
    }]
  }]);
  expect(flags(good)).toEqual([]);
  expect(flags(save([{
    ...panel,
    terminationRegister: [{
      device: "D",
      point: "stale"
    }]
  }], good))).toEqual(["security.schedule_reference"]);
});
test("an incomplete model cannot turn unobserved properties into passes or erase an observed failure", () => {
  const limited = {
    initial: 0,
    closed: true,
    stateLimit: 1,
    modes: [{
      ...obs,
      freeEgress: false,
      next: [1]
    }, {
      ...obs,
      next: []
    }]
  };
  const model = save([zone, {
    ...openingRecord,
    safetyModel: limited
  }]);
  expect(flags(model)).toEqual(["security.emergency_egress", "security.model_incomplete"]);
  expect(flags(save([{
    ...openingRecord,
    safetyModel: {
      ...safe,
      closed: false
    }
  }], model))).toEqual(["security.model_incomplete"]);
  expect(flags(save([openingRecord], model))).toEqual(["security.model_incomplete"]);
  withPackSet(enabled, () => {
    for (const safetyModel of [{
      ...safe,
      stateLimit: 50001
    }, {
      ...safe,
      initial: 2
    }, {
      ...safe,
      modes: [{
        ...obs,
        next: [5]
      }]
    }]) {
      expect(commandSchema.safeParse({
        type: "save_catalog_entry",
        entry: {
          ...openingRecord,
          safetyModel
        }
      }).success).toBe(false);
    }
  });
});
