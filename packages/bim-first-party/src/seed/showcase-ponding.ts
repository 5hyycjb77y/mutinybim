// SPDX-License-Identifier: Apache-2.0
import { commandSchema, type Command } from "@permitzip/bim-kernel";
import { BUILD_GRADING_SURFACE } from "@permitzip/bim-pack-civil";

/** Two identical depressions, except for an outlet through the east rim of the second. */
export function showcasePonding(): readonly Command[] {
  const groupId = "group-c110", sheetId = "sheet-c110";
  const study = (id: string, name: string, x: number, paperX: number, outlet: boolean): Command[] => {
    const viewId = "view-" + id, y = 410_000;
    // Survey the circular rim every three degrees. Lower the eastern edge to drain the second yard.
    const spotPoints = [{ xMm: x, yMm: y, elevationMm: 0 }];
    for (let i = 0; i < 120; i++) {
      const angle = i * Math.PI / 60;
      spotPoints.push({
        xMm: x + 10_000 * Math.cos(angle), yMm: y + 10_000 * Math.sin(angle),
        elevationMm: outlet && Math.min(i, 120 - i) <= 2 ? -50 : 900,
      });
    }
    return [
      commandSchema.parse({
        type: BUILD_GRADING_SURFACE, id, levelId: "L1", name, role: "proposed",
        linearUnit: "m", featureLineIds: [], spotPoints,
      }),
      { type: "assign_elements_to_group", groupId, ids: [id] },
      {
        type: "create_view", viewId, name, viewType: "floor_plan",
        crop: { min: { x: x - 12_000, y: y - 12_000 }, max: { x: x + 12_000, y: y + 12_000 } },
        props: {
          discipline: "civil", level: "Level 1", scale: 75, groupDisplay: { [groupId]: "show" },
          civilSite: { mode: "grading", maskBuildingInterior: false, showLegend: false },
        },
      },
      { type: "place_viewport", viewportId: "vp-" + id, sheetId, viewId, center: { x: paperX, y: 275 }, scale: 75 },
    ];
  };
  return [
    { type: "create_group", groupId, name: "C-110 Yard drainage study", defaultVisibility: "hide" },
    { type: "create_sheet", sheetId, number: "C-110", name: "YARD DRAINAGE", discipline: "civil", group: "Civil", sortOrder: 60 },
    ...study("gs-c110-yard", "C-110 Yard with a closed rim", 810_000, 210, false),
    ...study("gs-c110-open", "C-110 Yard with an east outlet", 850_000, 575, true),
    {
      type: "create_text_note", itemId: "c110-question", ownerId: sheetId, at: { x: 45, y: 45 }, width: 660, textSize: 6,
      paragraphs: [{ runs: [{ text: "Where does the yard hold water?", bold: true }] }],
    },
    {
      type: "create_text_note", itemId: "c110-check", ownerId: sheetId, at: { x: 45, y: 495 }, width: 660, textSize: 4,
      paragraphs: [
        { runs: [{ text: "Run civil-ponding on Showcase to compare the closed rim with the east outlet. Check the spill point, depth and volume." }] },
        { runs: [{ text: "Inspect the trapped water warning for the closed yard. The terrain check does not predict rainfall, pipe capacity or downstream flow." }] },
      ],
    },
  ];
}
