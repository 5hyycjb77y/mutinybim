// SPDX-License-Identifier: Apache-2.0
/**
 * A hollow, rounded or rolled profile is read only as its outside size. A wall, slab, roof or room built from that
 * would be solid and square-cornered where the file's isn't, so it stays linked with the reason, as a column does.
 */
import { importIfc } from "../src";
import { IfcText, hostModel } from "./i9-fixtures";

const opts = { model: hostModel(), referenceId: "ref", sourceKey: "sw", sourceId: "v1", label: "Other tool", disciplines: ["architecture", "structural"] };

const PROFILES = {
  plain: (x: number, y: number) => ["IFCRECTANGLEPROFILEDEF", `${x}.,${y}.`],
  hollow: (x: number, y: number) => ["IFCRECTANGLEHOLLOWPROFILEDEF", `${x}.,${y}.,12.,$,$`],
  rounded: (x: number, y: number) => ["IFCROUNDEDRECTANGLEPROFILEDEF", `${x}.,${y}.,${Math.min(x, y) / 4}`],
} as const;

/** One product of `type`, `x` by `y` in plan and `depth` tall, and the elements of `kind` it came in as. */
function plan(type: string, kind: string, profile: keyof typeof PROFILES, [x, y, depth]: readonly [number, number, number], tail: string) {
  const t = IfcText.start();
  t.storey("Level 1", 0);
  const [name, sizes] = PROFILES[profile](x, y) as [string, string];
  const solid = t.extrude(t.add(name, `.AREA.,$,#${t.axis2([0, 0])},${sizes}`), depth);
  t.product("Level 1", type, "P", [5000, 5000, 0], t.body([solid]), tail);
  const got = importIfc(t.text(), opts);
  return { made: got.records.filter((e) => e.kind === kind).length, report: JSON.stringify(got.report) };
}

const KINDS = [
  ["IFCWALL", "wall", [4000, 150, 3000], ".STANDARD."],
  ["IFCSLAB", "slab", [4000, 4000, 200], ".FLOOR."],
  ["IFCROOF", "architecture.roof", [4000, 4000, 200], ".FLAT_ROOF."],
  ["IFCSPACE", "room", [4000, 4000, 3000], ".ELEMENT.,.INTERNAL.,$"],
] as const;

describe.each(KINDS)("%s drawn with a profile read only as its outside size", (type, kind, size, tail) => {
  it.each(["hollow", "rounded"] as const)("stays linked with the reason: %s", (profile) => {
    const { made, report } = plan(type, kind, profile, size, tail);
    expect(made).toBe(0);
    expect(report).toContain("a hollow or rolled section");
  });

  it("still converts a plain rectangle of the same size", () => {
    const { made, report } = plan(type, kind, "plain", size, tail);
    expect(made).toBe(1);
    expect(report).not.toContain("a hollow or rolled section");
  });
});
