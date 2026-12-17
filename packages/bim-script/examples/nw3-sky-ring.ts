// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Rotate a synthetic rooftop ring planter past a fixed column. This checks one rigid body, not the roof assembly." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Level 1", elevation: units.mm(0) });
    const length = 600, width = 1200, height = 500;
    const moving = parts.part("NW3 Sky Ring cross-check", { type: "Ring planter", category: "generic" })
      .planSymbol([{ kind: "rect", center: [0, 0], size: [length, width] }])
      .box({ length: units.mm(length), width: units.mm(width), height: units.mm(height) }).build();
    const plainBox = (type: string, l: number, w: number, h: number, base = 0) => ({
      familyName: "NW3 cross-check", typeName: type, category: "generic" as const,
      typeParams: [], typeValues: {}, instanceParams: [], connectors: [],
      geometry: [{ kind: "box" as const, center: [0, 0, base + h / 2] as [number, number, number], size: [l, w, h] as [number, number, number] }],
      symbol: [{ kind: "rect" as const, center: [0, 0] as [number, number], size: [l, w] as [number, number] }],
      tagFields: ["mark"], source: { kind: "builtin" as const, libraryVersion: "nw3" },
    });
    // 13,600 mm at -15 degrees. Decimal literals avoid host trig in the
    // isolated script and preserve the corpus placement to well under 1 μm.
    const position = { x: -65000 + 13136.59123753133, y: -63000 - 3519.939013394282 };
    const offsetMm = 0, rotationDeg = -15;
    const localPivot = [-13600, 0, 0] as [number, number, number];
    const localAxis = [0, 0, 1] as [number, number, number];
    const column = { length: 600, width: 600, height: 4500, position: { x: -50900, y: -63000 }, offsetMm: -2000, rotationDeg: 0 };
    ctx.edit({ type: "place_part", partId: "nw3-sky-planter", typeId: "nw3-sky-planter-type", levelId,
      partType: moving, position, offsetMm, rotationDeg, mark: "NW3-P" });
    ctx.edit({ type: "place_part", partId: "nw3-sky-column", typeId: "nw3-sky-column-type", levelId,
      partType: plainBox("Fixed perimeter column", column.length, column.width, column.height),
      position: column.position, offsetMm: column.offsetMm, rotationDeg: column.rotationDeg, mark: "NW3-C" });
    ctx.label("Turn the ring planter past its fixed column");
    const answer = checks.move(ctx, { partId: "nw3-sky-planter", kind: "turn", localAxis,
      localPivot: [units.mm(localPivot[0]), units.mm(localPivot[1]), units.mm(localPivot[2])],
      from: units.deg(0), to: units.deg(30) });
    ctx.report("Ring planter", { state: answer.state, firstContactDeg: answer.firstContactDeg,
      witness: answer.contacts[0] ?? null, minimumClearance: answer.minimumClearance,
      unresolved: answer.unresolvedEvidence.slice(0, 3) });
    ctx.report("xcheck", { units: { length: "mm", angle: "deg" }, moving: { length, width, height, position, offsetMm, rotationDeg },
      motion: { kind: "turn", localAxis, localPivot, from: 0, to: 30 }, obstacles: [column] });
  },
});
