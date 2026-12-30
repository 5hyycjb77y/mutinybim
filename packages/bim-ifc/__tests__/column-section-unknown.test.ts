/**
 * @jest-environment node
 *
 * A steel column whose section no catalogue has is written as a block of its overall size, and the report says so.
 */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import { exportIfc } from "../src";
import { PROJECT } from "./a13a-ifc-support";

installFirstPartyAddOns();

function write(section: string | null, steel = true) {
  const m = twoLevels();
  m.ok({ type: "create_element", elementId: "col", levelId: "L1", kind: "column", ...(steel ? { classId: "struct.column_steel", material: "steel" as const } : { material: "concrete" as const }), placement: { kind: "point", position: { x: 0, y: 0 } }, size: { widthMm: 168, depthMm: 168, heightMm: 3000 }, ...(section ? { values: { "struct.section": section } } : {}) });
  return exportIfc({ model: m.head, project: PROJECT, timeStamp: "2026-12-30T00:00:00" });
}

it.each(["PIPE6STD", "HSS6.625X0.280", "L6X4X1/2"])("names %s", (section) => {
  const { text, report } = write(section);
  expect(text).toContain("IFCRECTANGLEPROFILEDEF");
  expect(report.approximated).toEqual([{ elementId: "col", ifcClass: "IfcColumn", kind: "placeholder_body", why: expect.stringContaining(section) }]);
  expect(report.warnings).toContain(report.approximated[0]?.why);
});

it.each(["W10X33", "HSS6X6X1/4"])("%s keeps its real shape and isn't named", (section) => {
  const { text, report } = write(section);
  expect(text).toMatch(/IFCARBITRARY(CLOSED|PROFILEDEFWITHVOIDS)/);
  expect(report.approximated).toEqual([]);
});

it("a rectangular concrete column, and one with no section stated, aren't named", () => {
  expect(write("24x24", false).report.approximated).toEqual([]);
  expect(write(null).report.approximated).toEqual([]);
});
