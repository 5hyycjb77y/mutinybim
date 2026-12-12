/** @jest-environment node */
import { DEFAULT_SETTINGS, asElementId, asRevision, landImport, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { importIfc } from "@permitzip/bim-ifc";
import { modelFileText, parseModelFile } from "../src/model-file";

// A small synthetic IFC4 furnishing item. Importing an item as a part uses its
// bounds as the native representation, so the plan records that approximation.
const IFC = `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');
FILE_NAME('approximation.ifc','2026-12-11T00:00:00',(''),(''),'','','');
FILE_SCHEMA(('IFC4'));
ENDSEC;
DATA;
#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);
#2=IFCUNITASSIGNMENT((#1));
#3=IFCAXIS2PLACEMENT3D(#4,$,$);
#4=IFCCARTESIANPOINT((0.,0.,0.));
#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#3,$);
#6=IFCPROJECT('0000000000000000000001',$,'Synthetic',$,$,$,$,(#5),#2);
#7=IFCLOCALPLACEMENT($,#3);
#8=IFCBUILDINGSTOREY('0000000000000000000002',$,'Level 1',$,$,#7,$,$,.ELEMENT.,0.);
#9=IFCRELAGGREGATES('0000000000000000000003',$,$,$,#6,(#8));
#10=IFCCARTESIANPOINT((0.,0.));
#11=IFCAXIS2PLACEMENT2D(#10,$);
#12=IFCRECTANGLEPROFILEDEF(.AREA.,$,#11,1200.,800.);
#13=IFCDIRECTION((0.,0.,1.));
#14=IFCEXTRUDEDAREASOLID(#12,$,#13,900.);
#15=IFCSHAPEREPRESENTATION(#5,'Body','SweptSolid',(#14));
#16=IFCPRODUCTDEFINITIONSHAPE($,$,(#15));
#17=IFCLOCALPLACEMENT(#7,#3);
#18=IFCFURNISHINGELEMENT('0000000000000000000004',$,'Synthetic item',$,$,#17,#16,'P-1',.NOTDEFINED.);
#19=IFCRELCONTAINEDINSPATIALSTRUCTURE('0000000000000000000005',$,$,$,(#18),#8);
ENDSEC;
END-ISO-10303-21;
`;

function geometryApproximation(element: BimElement | undefined) {
  const provenance = element && "provenance" in element ? element.provenance : undefined;
  return provenance && "geometryApproximation" in provenance ? provenance.geometryApproximation : undefined;
}

it.each([
  { kind: "component", source: IFC, reason: "The imported component body is represented by a plan bounding rectangle." },
  {
    kind: "wall",
    source: IFC.replace("IFCRECTANGLEPROFILEDEF(.AREA.,$,#11,1200.,800.)", "IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,$,#11,4000.,150.,12.,$,$)")
      .replace("IFCFURNISHINGELEMENT", "IFCWALL").replace(".NOTDEFINED.", ".STANDARD."),
    reason: "Only the outer bound of the section was imported as a solid.",
  },
] as const)("retains the imported $kind approximation through a saved model file", ({ kind, source, reason }) => {
  const host: ModelState = {
    modelId: "approximation-host", revision: asRevision(0),
    elements: { [asElementId("ground")]: { id: asElementId("ground"), kind: "level", version: 1, authoredRev: {}, name: "Level 1", elevationMm: 0 } },
    connections: [], settings: DEFAULT_SETTINGS,
  };
  const plan = importIfc(source, {
    model: host, referenceId: "synthetic-reference", sourceKey: "approx", sourceId: "synthetic-version",
    label: "Synthetic IFC", disciplines: ["architecture"],
  });
  const imported = plan.records.find((record) => record.kind === kind);
  if (!imported) throw new Error(JSON.stringify(plan.report));
  expect(geometryApproximation(imported)).toMatchObject({ reasons: expect.arrayContaining([reason]) });

  const adopted = landImport(host, plan.records).model;
  const reopened = parseModelFile(modelFileText(adopted), "approximation.model.json");
  const saved = reopened.elements[imported.id];
  expect(saved?.kind).toBe(kind);
  expect(geometryApproximation(saved)).toEqual(geometryApproximation(imported));

  const authored = reopened.elements.ground;
  expect(geometryApproximation(authored)).toBeUndefined();
});
