/**
 * @jest-environment node
 *
 * Clean Export P4 (s13): steel beams and columns export their real rolled
 * section profile (`IfcIShapeProfileDef`) instead of filling the section voids
 * with an `IfcRectangleProfileDef` bounding box.
 */
import { createShowcaseDemoModel } from "@permitzip/bim-first-party/seed";
import { activeClassRegistry, classSolidsOf, DEFAULT_SETTINGS, asRevision, landImport, withUpgradePolicy, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { exportIfc, importIfc, readStep, type ReadEntity, type StepFile } from "../src";
import { twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import { num, ofType, ref, refs, text } from "./a13a-ifc-support";

const PROJECT = { id: "4c9b2e11-7d5a-4f38-8a19-6c2d0e4f5a81", name: "Clean Export P4" };
const TIME_STAMP = "2026-12-10T00:00:00";
const emptyModel = (): ModelState => ({ modelId: "readback", revision: asRevision(0), elements: {}, connections: [], settings: DEFAULT_SETTINGS });

function profileOf(file: StepFile, product: ReadEntity): { solid: ReadEntity; profile: ReadEntity } {
  const shape = file.entities.get(ref(product, 6));
  const rep = shape ? file.entities.get(refs(shape, 2)[0] ?? -1) : undefined;
  const solid = rep ? file.entities.get(refs(rep, 3)[0] ?? -1) : undefined;
  const profile = solid ? file.entities.get(ref(solid, 0)) : undefined;
  if (!solid || !profile) throw new Error(`missing extruded solid or profile for #${product.id}`);
  return { solid, profile };
}

function polyArea(pts: readonly { readonly x: number; readonly y: number }[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}

describe("Clean Export P4: real steel section profiles (s13)", () => {
  it("s13: exports a W16x26 steel beam and W10x33 steel column with IfcIShapeProfileDef matching native section area, while keeping generic rectangular beams rectangular", () => {
    const m = twoLevels("p4-s13");
    withUpgradePolicy(() => true, () => {
      m.ok({
        type: "create_element",
        elementId: "plain-beam",
        levelId: "L2",
        kind: "beam",
        placement: { kind: "line", start: { x: 0, y: 0 }, end: { x: 5000, y: 0 } },
      });
      m.ok({
        type: "create_element",
        elementId: "steel-beam",
        levelId: "L2",
        kind: "beam",
        classId: "struct.beam_steel",
        label: "W16X26",
        placement: { kind: "line", start: { x: 0, y: 3000 }, end: { x: 5100, y: 3000 } },
        values: { "struct.section": "W16X26" },
      });
      m.ok({
        type: "create_element",
        elementId: "steel-col",
        levelId: "L1",
        kind: "column",
        classId: "struct.column_steel",
        material: "steel",
        placement: { kind: "point", position: { x: 0, y: 3000 }, rotationDeg: 90 },
        size: { widthMm: 254, depthMm: 254 },
        topLevelId: "L2",
        values: { "struct.section": "W10x33" },
      });
    });

    const out = exportIfc({ model: m.head, project: PROJECT, timeStamp: TIME_STAMP });
    const file = readStep(out.text);
    const byId = (id: string) => {
      const gid = out.report.globalIds[id];
      const entity = [...file.entities.values()].find((e) => text(e, 0) === gid);
      if (!entity) throw new Error(`missing entity for ${id}`);
      return entity;
    };

    // Control: generic non-steel beam remains rectangular.
    expect(profileOf(file, byId("plain-beam")).profile.type).toBe("IFCRECTANGLEPROFILEDEF");

    // Steel beam: real IfcIShapeProfileDef whose volume matches native 3-block section volume (not filled bounding box).
    const beamRes = profileOf(file, byId("steel-beam"));
    expect(beamRes.profile.type).toBe("IFCISHAPEPROFILEDEF");
    const bW = num(beamRes.profile, 3) ?? 0;
    const bD = num(beamRes.profile, 4) ?? 0;
    const bTw = num(beamRes.profile, 5) ?? 0;
    const bTf = num(beamRes.profile, 6) ?? 0;
    const bLen = num(beamRes.solid, 3) ?? 0;
    const ifcBeamVol = (2 * bW * bTf + (bD - 2 * bTf) * bTw) * bLen;
    const beamParts = classSolidsOf(m.head.elements["steel-beam"]!, { elements: m.head.elements, floorMm: 0 }, activeClassRegistry());
    const blocks = beamParts?.[0]?.shape.form === "prisms" ? beamParts[0].shape.blocks : [];
    expect(blocks).toHaveLength(3);
    const nativeBeamVol = blocks.reduce((v, b) => v + polyArea(b.outline) * (b.z1 - b.z0), 0);
    expect(ifcBeamVol).toBeCloseTo(nativeBeamVol, -2);
    expect(ifcBeamVol).toBeLessThan(bW * bD * bLen * 0.5);

    // Steel column: real IfcIShapeProfileDef with valid IFC4 thickness constraints.
    const colRes = profileOf(file, byId("steel-col"));
    expect(colRes.profile.type).toBe("IFCISHAPEPROFILEDEF");
    const cW = num(colRes.profile, 3) ?? 0;
    const cD = num(colRes.profile, 4) ?? 0;
    const cTw = num(colRes.profile, 5) ?? 0;
    const cTf = num(colRes.profile, 6) ?? 0;
    expect(cTw).toBeGreaterThan(0);
    expect(cTw).toBeLessThan(cW);
    expect(cTf).toBeGreaterThan(0);
    expect(2 * cTf).toBeLessThan(cD);
  });

  it("exports all 72 Showcase steel beams and 48 steel columns as IfcIShapeProfileDef and round-trips every member", () => {
    const model = createShowcaseDemoModel("showcase");
    const out = exportIfc({ model, project: PROJECT, timeStamp: TIME_STAMP });
    const file = readStep(out.text);

    const beams = ofType(file, "IFCBEAM");
    const cols = ofType(file, "IFCCOLUMN");
    expect(beams).toHaveLength(72);
    expect(cols).toHaveLength(48);

    for (const product of [...beams, ...cols]) {
      const { profile } = profileOf(file, product);
      expect(profile.type).toBe("IFCISHAPEPROFILEDEF");
    }

    const back = importIfc(out.text, {
      model: emptyModel(),
      referenceId: "ref",
      sourceKey: "rt",
      sourceId: "rt",
      label: "Round trip",
      disciplines: ["architecture", "structure"],
    });
    const landed = withUpgradePolicy(() => true, () => landImport(emptyModel(), back.records)).model;
    const rtBeams = Object.values(landed.elements).filter((e): e is BimElement => e.kind === "beam");
    const rtCols = Object.values(landed.elements).filter((e): e is BimElement => e.kind === "column");
    expect(rtBeams).toHaveLength(72);
    expect(rtCols).toHaveLength(48);
  }, 120_000);
});
