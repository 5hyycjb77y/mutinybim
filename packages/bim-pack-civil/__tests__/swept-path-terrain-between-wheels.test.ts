/** @jest-environment node */
import { asElementId } from "@permitzip/bim-kernel";
import { PackSet, withPackSet } from "@permitzip/bim-pack";
import { qty } from "@permitzip/bim-units";
import { CIVIL_PACK, DESIGN_VEHICLES, evaluateSweptPathTerrain, gradingSurfaceRecord, solveVehicleSweptPath, type TinFace } from "../src";

const set = PackSet.create([CIVIL_PACK]);
const surfaceId = "drive";
const vehicle = { ...DESIGN_VEHICLES.su_30, groundClearanceMm: 250 };
// SU-30 is 8 ft wide. The check samples y = 0 and y = +/-1073 mm (0.88 x 8 ft / 2), plus the bumper corners.

/** Strips running the whole length of the path. Each entry is [y, z] in mm. gap leaves one strip out. */
function strips(line: readonly (readonly [number, number])[], gap?: number, trailerOnly = false) {
  const points = line.flatMap(([y, z], i) => [-45000, trailerOnly ? -10000 : 10000].map((x) => ({
    id: `${i}/${x}`, easting: qty("length", x, "mm"), northing: qty("length", y, "mm"), elevation: qty("length", z, "mm"),
  })));
  const faces: TinFace[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    if (i === gap) continue;
    const a = 2 * i;
    faces.push({ a, b: a + 1, c: a + 3 }, { a, b: a + 3, c: a + 2 });
  }
  if (trailerOnly) {
    const a = points.length;
    for (const y of [-5000, 5000]) for (const x of [-10000, 10000]) {
      points.push({ id: "flat/" + points.length, easting: qty("length", x, "mm"), northing: qty("length", y, "mm"), elevation: qty("length", 0, "mm") });
    }
    faces.push({ a, b: a + 1, c: a + 3 }, { a, b: a + 3, c: a + 2 });
  }
  return gradingSurfaceRecord(asElementId(surfaceId), { id: surfaceId, name: surfaceId, role: "proposed", linearUnit: "mm", sourceLinearUnit: "mm", points, faces });
}
const ridge = (y: number) => strips([[-5000, 0], [y - 200, 0], [y, 400], [y + 200, 0], [5000, 0]]);
const slot = (y: number) => strips([[-5000, 0], [y - 125, 0], [y + 125, 0], [5000, 0]], 1);
const check = (drive: ReturnType<typeof strips>) => withPackSet(set, () =>
  evaluateSweptPathTerrain(solveVehicleSweptPath([{ x: 0, y: 0 }, { x: 600, y: 0 }], vehicle), { drive }, { surfaceId }));

test("control: flat ground passes", () => expect(check(strips([[-5000, 0], [5000, 0]])).status).toBe("PASS"));
test("control: a 400 mm ridge under the centre line high-centres on 250 mm of clearance", () => {
  const r = check(ridge(0));
  expect(r.status).toBe("CONFLICT");
  expect(r.conflicts[0]).toMatchObject({ kind: "high_centred" });
  expect(r.conflicts[0]?.marginMm).toBeCloseTo(-150);
});
test("control: a 250 mm slot under the centre line is not evaluated", () => expect(check(slot(0)).status).toBe("NOT_EVALUATED"));
test("control: the same ridge and slot 3 m to the side do not matter", () => {
  expect(check(ridge(3000)).status).toBe("PASS");
  expect(check(slot(3000)).status).toBe("PASS");
});

test.each([-600, -400, 400, 600])("the same ridge %i mm off centre still high-centres", (y) => {
  const r = check(ridge(y));
  expect(r.conflicts.some((c) => c.kind === "high_centred")).toBe(true);
  expect(r.conflicts[0]?.marginMm).toBeCloseTo(-150);
});
test.each([-600, -400, 400, 600])("the same slot %i mm off centre is not a plain pass", (y) => expect(check(slot(y)).status).toBe("NOT_EVALUATED"));

test("a narrow slot under only the trailer invalidates coverage", () => {
  const drive = strips([[-5000, 0], [523, 0], [525, 0], [5000, 0]], 1, true);
  const result = withPackSet(set, () => evaluateSweptPathTerrain(
    solveVehicleSweptPath([{ x: 0, y: 0 }, { x: 600, y: 0 }], DESIGN_VEHICLES.wb_67),
    { drive }, { surfaceId, groundClearanceMm: 250 },
  ));
  expect(result.status).toBe("NOT_EVALUATED");
  expect(result.conflicts[0]).toMatchObject({ body: "trailer", kind: "off_surface" });
});
