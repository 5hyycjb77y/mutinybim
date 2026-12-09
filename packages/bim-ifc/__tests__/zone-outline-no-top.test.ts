/**
 * @jest-environment node
 *
 * A zone drawn as an outline with no top has no body in the file. The export
 * report says so instead of leaving the shape out without a word.
 */
import { asElementId, type BimElement } from "@permitzip/bim-kernel";
import { exportIfc, readStep } from "../src";
import { PROJECT_ID, TIME_STAMP, syntheticModel } from "./c5i-model";

const outline = [{ x: 0, y: 0 }, { x: 4200, y: 0 }, { x: 4200, y: 3500 }, { x: 0, y: 3500 }];
const zone = (id: string, top?: number): BimElement =>
  ({
    id: asElementId(id), kind: "zone", version: 0, authoredRev: {}, name: `Fire area ${id}`, purpose: "fire_area", spaceIds: [],
    bounds: { kind: "outline", levelId: "lvl-1", outline, ...(top !== undefined ? { top } : {}) },
  }) as unknown as BimElement;

function exported(z: BimElement) {
  const out = exportIfc({ model: syntheticModel([z]), project: { id: PROJECT_ID, name: "Synthetic kitchen" }, timeStamp: TIME_STAMP });
  const entity = [...readStep(out.text).entities.values()].find((e) => e.type === "IFCSPATIALZONE");
  return { body: entity?.args[6]?.kind, warnings: out.report.warnings.filter((w) => w.includes(String(z.id))) };
}

it("writes a body for an outlined zone with a top, and says nothing", () => {
  expect(exported(zone("fa-1", 3200))).toEqual({ body: "ref", warnings: [] });
});

it("warns when an outlined zone has no top and is written without a body", () => {
  const { body, warnings } = exported(zone("fa-2"));
  expect(body).not.toBe("ref");
  expect(warnings).toEqual([expect.stringContaining("no top height")]);
});
