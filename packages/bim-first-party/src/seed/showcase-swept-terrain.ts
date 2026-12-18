// SPDX-License-Identifier: Apache-2.0
import type { Command } from "@permitzip/bim-kernel";
import { CREATE_FEATURE_LINE, IMPORT_LANDXML_SURFACES } from "@permitzip/bim-pack-civil";

// C-107 is a separate test pad east of the campus. Both lanes start flat,
// then rise 6% (north) and 12% (south) from easting 600 m. LandXML is N,E,Z.
const ramp = `<LandXML version="1.2"><Units><Metric linearUnit="meter"/></Units>
<Surfaces><Surface name="C107 Ramp"><Definition surfType="TIN"><Pnts>
<P id="1">391 588 0</P><P id="2">391 600 0</P><P id="3">391 612 1.44</P>
<P id="4">397 588 0</P><P id="5">397 600 0</P><P id="6">397 612 1.44</P>
<P id="7">403 588 0</P><P id="8">403 600 0</P><P id="9">403 612 0.72</P>
<P id="10">409 588 0</P><P id="11">409 600 0</P><P id="12">409 612 0.72</P>
</Pnts><Faces>
<F>1 2 5</F><F>1 5 4</F><F>2 3 6</F><F>2 6 5</F>
<F>4 5 8</F><F>4 8 7</F><F>5 6 9</F><F>5 9 8</F>
<F>7 8 11</F><F>7 11 10</F><F>8 9 12</F><F>8 12 11</F>
</Faces></Definition></Surface></Surfaces></LandXML>`;

export function showcaseSweptTerrain(): readonly Command[] {
  const groupId = "group-c107";
  const sheetId = "sheet-c107";
  const viewId = "view-c107";
  const terrain = { surfaceId: "gs-c107-ramp", maxGradePct: 10 };
  const lane = (id: string, name: string, yMm: number) => ({
    type: CREATE_FEATURE_LINE, id, name, levelId: "L1", role: "swept_path", sweptPathTerrain: terrain,
    vertices: [597000, 609000].map(xMm => ({ xMm, yMm, relativeToSurfaceId: terrain.surfaceId })),
  } as unknown as Command);
  const note = (id: string, y: number, size: number, text: string, bold = false): Command => ({
    type: "create_text_note", itemId: "c107-" + id, ownerId: sheetId, at: { x: 45, y }, width: 700,
    textSize: size, paragraphs: [{ runs: [{ text, bold }] }],
  });
  return [
    { type: "create_group", groupId, name: "C-107 Truck ramp study", defaultVisibility: "hide" },
    { type: IMPORT_LANDXML_SURFACES, landXml: ramp, levelId: "L1" } as unknown as Command,
    lane("fl-c107-a", "A  /  SU-30", 406000),
    lane("fl-c107-b", "B  /  SU-30", 394000),
    { type: "assign_elements_to_group", ids: [terrain.surfaceId, "fl-c107-a", "fl-c107-b"], groupId },
    {
      type: "create_view", viewId, name: "SU-30 ramp grades", viewType: "floor_plan",
      crop: { min: { x: 585000, y: 389000 }, max: { x: 615000, y: 411000 } },
      props: {
        discipline: "civil", level: "Level 1", scale: 60, groupDisplay: { [groupId]: "show" },
        civilSite: { mode: "grading", maskBuildingInterior: false, showLegend: false, showSweptPath: true },
      },
    },
    { type: "create_sheet", sheetId, number: "C-107", name: "TRUCK RAMP GRADES", discipline: "civil", group: "Civil", sortOrder: 57 },
    { type: "place_viewport", viewportId: "vp-c107", sheetId, viewId, center: { x: 385, y: 300 }, scale: 60, title: "none" },
    note("title", 42, 6, "SU-30   /   Which ramp exceeds the grade limit?", true),
    note("limit", 62, 4, `Project input   /   ${terrain.maxGradePct}% maximum grade for this synthetic study. No code limit assumed.`, true),
    note("route", 78, 3.5, "Both routes run east from the flat approach. Station zero is the starting front axle. The heavy outline shows the first conflict or the final pose."),
    note("method", 510, 3.5, "Grade is the rise between axles divided by the wheelbase. The marker identifies the first failing sample. Short features can fall between samples."),
    note("replay", 527, 3.5, "Grade only   /   Run civil-swept-terrain on Showcase to read both routes. Check clearance and overhangs separately with vehicle-specific limits."),
  ];
}
