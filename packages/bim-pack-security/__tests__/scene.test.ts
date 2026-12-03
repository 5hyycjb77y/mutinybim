/** @jest-environment node */
import { asElementId, type Component } from "@permitzip/bim-kernel";
import { PackSet, PACK_READ_POINT } from "@permitzip/bim-pack";
import { assessModelCoverage, assessSecurityModel, serializeStudioBuilding, studioBuildingSchema, type RigidPoseProvider } from "@permitzip/bim-pack-security";
import { electrical, enabled, flags, invalid, openingRecord, safe, save, supply, zone } from "./fixtures/assessment";
import { level, model, source, specimen } from "./fixtures/studio";
const component = (id: string, x: number, y: number): Component => ({
  id: asElementId(id),
  version: 0,
  authoredRev: {},
  kind: "component",
  typeName: "Synthetic abstract solid",
  category: "furniture",
  size: {
    x: 300,
    y: 300
  },
  position: {
    x,
    y
  },
  rotationDeg: 0,
  placement: {
    kind: "point",
    levelId: level.id,
    position: {
      x,
      y
    },
    offsetMm: 1000,
    rotationDeg: 0
  }
});
const geometry = model(...Object.values(specimen().elements), component("P1", 0, 1000), component("P2", 0, 1200), component("B", 10000, 12000));
const observer = (elementId: string) => ({
  elementId,
  direction: [1, -0.5, 0] as [number, number, number],
  rangeM: 8,
  halfAngleDeg: 80
});
const target = {
  openingId: "D1",
  levelId: "L1",
  sourceY: "south",
  sampleOffsetsMm: [[0, 0, 1000], [100, 0, 1000]],
  observers: [observer("P1"), observer("P2")],
  obstructions: [{
    elementId: "B",
    heightMm: 300
  }],
  requiredFraction: 1
} as const;
const far = {
  rotation: [0, 0, 0, 1],
  translationM: [10, 10, 10]
} as const;
const localBound = {
  min: [-0.1, -0.1, -0.1],
  max: [0.1, 0.1, 0.1]
} as const;
test("extracts metre geometry from authored placements, gives only aggregate results and refuses incomplete declared inputs", () => {
  expect(assessModelCoverage(geometry, target)).toMatchObject({
    status: "pass",
    nominal: "pass",
    nMinusOne: "pass",
    minimumNMinusOneFraction: 1
  });
  expect(assessModelCoverage(geometry, {
    ...target,
    observers: [observer("P1")]
  })).toMatchObject({
    status: "fail",
    nominal: "pass",
    nMinusOne: "fail",
    minimumNMinusOneFraction: 0
  });
  for (const override of [{
    levelId: "missing"
  }, {
    openingId: "missing"
  }, {
    observers: [observer("missing")]
  }, {
    obstructions: [{
      elementId: "missing",
      heightMm: 300
    }]
  }]) expect(assessModelCoverage(geometry, {
    ...target,
    ...override
  }).status).toBe("could_not_verify");
  const changed = Object.values(geometry.elements).map(el => el.kind === "opening" ? {...el, offset: el.offset+500} : el);
  expect(assessModelCoverage(model(...changed),target).status).toBe("could_not_verify");
  const read = enabled.items(PACK_READ_POINT).find(r => r.id === "security.model_coverage")!;
  expect(read.run(geometry, target)).toEqual(assessModelCoverage(geometry, target));
  expect(PackSet.create([]).items(PACK_READ_POINT).some(r => r.id === read.id)).toBe(false);
});
test("single-loss minimum across a finite domain and unknown between sampled poses; evidence of failure survives truncation", () => {
  const shape = {
    ...target,
    movingBoundsM: [localBound]
  };
  const provider: RigidPoseProvider = {
    poses: () => ({
      domain: "sampled",
      poses: [far]
    })
  };
  const result = assessModelCoverage(geometry, shape, provider);
  expect(result).toMatchObject({
    status: "could_not_verify",
    poseCount: 1,
    minimumCoveredFraction: 1,
    minimumNMinusOneFraction: 1,
    nMinusOne: "could_not_verify"
  });
  expect(assessModelCoverage(geometry, shape, {
    poses: () => ({
      domain: "finite",
      poses: [far]
    })
  }).status).toBe("pass");
  const near = {
    translationM: [1.5, 0, 1],
    rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2]
  } as const;
  expect(assessModelCoverage(geometry, shape, {
    poses: () => ({
      domain: "sampled",
      poses: [near, far]
    })
  })).toMatchObject({
    status: "fail",
    minimumCoveredFraction: 0
  });
  expect(assessModelCoverage(geometry, shape).status).toBe("could_not_verify");
  expect(assessModelCoverage(geometry, {
    ...shape,
    poseSet: {
      domain: "finite",
      poses: [{
        ...far,
        rotation: [0, 0, 0, 0]
      }]
    }
  }).status).toBe("could_not_verify");
  expect(Object.keys(result).some(key => /angle|route|observerId|poseIndex|positions/i.test(key))).toBe(false);
});
test("opening safety, electrical and coverage findings clear together on corrected synthetic inputs", () => {
  const bad = save([zone, {
    ...openingRecord,
    safetyModel: invalid,
    modelScene: {
      ...target,
      observers: [observer("P1")]
    }
  }, {
    ...supply,
    dropCheck: electrical
  }], geometry);
  expect(flags(bad)).toEqual(["security.aggregate_coverage", "security.emergency_egress", "security.interlock_integrity", "security.motor_release", "security.voltage_drop"]);
  const good = save([{
    ...openingRecord,
    safetyModel: safe,
    modelScene: target
  }, {
    ...supply,
    dropCheck: {
      ...electrical,
      maximum_drop_pct: 25
    }
  }], bad);
  expect(flags(good)).toEqual([]);
  expect(assessSecurityModel(good)).toContainEqual(expect.objectContaining({
    record: "O",
    rule: "security.aggregate_coverage",
    status: "pass",
    remediationCategory: "Coverage review"
  }));
  expect(studioBuildingSchema.parse(JSON.parse(JSON.stringify(serializeStudioBuilding(good, source))))).toEqual(serializeStudioBuilding(geometry, source));
  const moved = model(...Object.values(good.elements).filter(e => e.id !== "P2"));
  expect(flags(moved)).toEqual(["security.aggregate_coverage"]);
});
