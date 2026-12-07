/** @jest-environment node */
import { DEFAULT_SETTINGS, asElementId, executeCommand, validateModel, type Command, type ModelState, type RunFitting } from "../src";

const FT = 304.8;
const IN = 25.4;
const system = { id: "sys-sa", kind: "supply_air" as const, name: "Supply Air 1" };
const levelId = "lvl-1";
const elevationMm = 10 * FT;
const trunkSize = { shape: "rect" as const, width: 14 * IN, height: 10 * IN };
type Point = { x: number; y: number };

function place(model: ModelState, command: Command): ModelState {
  const result = executeCommand(model, command);
  if (!result.ok) throw new Error(`${command.type}: ${result.error.message}`);
  return result.model;
}

function routeTrunk(model: ModelState, points: Point[]): ModelState {
  return place(model, { type: "route_run", idPrefix: "trunk", levelId, domain: "duct", size: trunkSize, elevationMm, system, points });
}

function trunkModel(points: Point[]): ModelState {
  const empty: ModelState = { modelId: "side-branch", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const level = place(empty, { type: "create_level", levelId, name: "Level 1", elevationMm: 0 });
  return routeTrunk(level, points);
}

function takeoff(segmentId: string, points: Point[]): Command {
  return {
    type: "route_run", idPrefix: "br", levelId, domain: "duct", size: { shape: "round", diameter: 8 * IN },
    elevationMm, system, points, from: { kind: "run_branch", segmentId },
  };
}

function expectTap(model: ModelState, host: NonNullable<RunFitting["host"]>): void {
  expect(model.elements["br-f1"]).toMatchObject({ fittingType: "tap", host });
  expect(validateModel(model)).toEqual([]);
}

// Case C2 from the merge probe: rebuilding the trunk reuses the segment ID on a parallel leg.
it("refuses to replay a side branch on a trunk leg that moved 20 ft", () => {
  const serpentine = [
    { x: 0, y: 0 }, { x: 10 * FT, y: 0 }, { x: 10 * FT, y: 20 * FT },
    { x: 30 * FT, y: 20 * FT }, { x: 30 * FT, y: 0 }, { x: 50 * FT, y: 0 },
  ];
  const base = trunkModel(serpentine);
  const branch = takeoff("trunk-s2", [{ x: 10 * FT, y: 10 * FT }, { x: 50 * FT, y: 10 * FT }]);
  expectTap(place(base, branch), { segmentId: asElementId("trunk-s2"), s: 3048, side: -1 });

  const trunkIds = Object.keys(base.elements).filter((id) => id.startsWith("trunk-"));
  const cleared = place(base, { type: "delete_elements", ids: trunkIds, policy: "cascade" });
  const rebuilt = routeTrunk(cleared, serpentine.slice(2));
  expect(rebuilt.elements["trunk-s2"]).toMatchObject({ start: { x: 9144, y: 6096 }, end: { x: 9144, y: 0 } });
  const replayed = executeCommand(rebuilt, branch);
  expect(replayed).toMatchObject({
    ok: false,
    error: { code: "unsupported_geometry", message: expect.stringContaining("Place the branch point on the trunk") },
  });
});

const straight = [{ x: 0, y: 0 }, { x: 20 * FT, y: 0 }];

it("allows a side branch at the trunk edge within the connector tolerance", () => {
  const model = trunkModel(straight);
  const y = trunkSize.width / 2 + DEFAULT_SETTINGS.connectorToleranceMm / 2;
  const branch = takeoff("trunk-s1", [{ x: 10 * FT, y }, { x: 10 * FT, y: 10 * FT }]);
  expectTap(place(model, branch), { segmentId: asElementId("trunk-s1"), s: 3048, side: 1 });
});

it("keeps the existing tap clearance at the trunk endpoint", () => {
  const model = trunkModel(straight);
  const branch = takeoff("trunk-s1", [{ x: 0, y: 0 }, { x: 0, y: 10 * FT }]);
  expect(executeCommand(model, branch)).toMatchObject({
    ok: false,
    error: { code: "outside_host", message: expect.stringContaining("of the end") },
  });
});
