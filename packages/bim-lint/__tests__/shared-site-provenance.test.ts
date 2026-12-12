import { asElementId, DEFAULT_SETTINGS, DEFAULT_SITE, type ModelState, type Wall } from "@permitzip/bim-kernel";
import { compareSharedSiteClashes } from "../src";

const site = { ...DEFAULT_SITE, id: asElementId("site"), version: 0, authoredRev: {}, crs: {
  crsCode: "synthetic", horizontalDatum: "synthetic", verticalDatum: "synthetic", linearUnit: "m" as const,
} };

function model(modelId: string, wall: Wall): ModelState {
  return {
    modelId,
    revision: 0 as ModelState["revision"],
    elements: {
      site,
      level: { id: asElementId("level"), kind: "level", name: "Level 1", elevationMm: 0, version: 0, authoredRev: {} },
      [wall.id]: wall,
    },
    connections: [],
    settings: DEFAULT_SETTINGS,
  };
}

function wall(id: string, provenance?: Wall["provenance"]): Wall {
  return {
    id: asElementId(id),
    kind: "wall",
    version: 0,
    authoredRev: {},
    start: { x: 0, y: 0 },
    end: { x: 4000, y: 0 },
    thickness: 200,
    height: 3000,
    wallType: "Synthetic",
    partition: { level: "Level 1", zone: "", discipline: "architecture" },
    ...(provenance ? { provenance } : {}),
  };
}

it("grades an imported simplified wall by bounds instead of exact native solids", () => {
  const approximation = { geometryApproximation: { reasons: ["Faceted source body simplified for this imported record."] } };
  const first = compareSharedSiteClashes(
    model("first", wall("approximate-wall", approximation)),
    model("second", wall("authored-wall")),
    [asElementId("approximate-wall")], [asElementId("authored-wall")], 500,
  );

  expect(first.first.coverage[0]).toMatchObject({
    precision: "bounds_only",
    reason: "approximate_shape",
    approximationReasons: approximation.geometryApproximation.reasons,
  });
  expect(first.pairs).toMatchObject({ exact: 0, boundsOnly: 1 });
});

it("keeps an authored wall eligible for native-solid comparison", () => {
  const result = compareSharedSiteClashes(
    model("first", wall("authored-a")),
    model("second", wall("authored-b")),
    [asElementId("authored-a")], [asElementId("authored-b")], 500,
  );

  expect(result.first.coverage[0]?.precision).toBe("native_solids");
  expect(result.pairs.exact).toBe(1);
});
