// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { Log } from "../../../../packages/bim-kernel/__tests__/a13a-fixtures";

// Create real level-bound walls and bounded rooms with the kernel command path.
// Cell centres are 4.2 × 3.2 m apart. Clear internal size: 4 × 3 m.
export function grid(cols = 1, rows = 1, levels = 1): ModelState {
  const m = new Log({ modelId: "heat-test", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS });
  for (let l = 0; l < levels; l++) {
    const levelId = "L" + l;
    m.ok({ type: "create_level", levelId, name: levelId, elevationMm: l * 3000 });
    function wall(id: string, x: number, y: number, dx: number, dy: number) {
      m.ok({ type: "create_element", elementId: id, kind: "wall", levelId,
        placement: { kind: "line", start: { x, y }, end: { x: x + dx, y: y + dy } },
        size: { heightMm: 3000, thicknessMm: 200 } });
    }
    for (let x = 0; x <= cols; x++) for (let y = 0; y <= rows; y++) {
      if (x < cols) wall(`H${l}-${x}-${y}`, x * 4200, y * 3200, 4200, 0);
      if (y < rows) wall(`V${l}-${x}-${y}`, x * 4200, y * 3200, 0, 3200);
    }
    for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) {
      const spaceId = `space-${l}-${x}-${y}`;
      m.ok({ type: "place_space_in_walls", spaceId, levelId, seed: { x: 4200 * x + 1000, y: 3200 * y + 1000 }, name: spaceId });
    }
  }
  return m.head;
}

export function add(model: ModelState, ...items: { id: string; [key: string]: unknown }[]): ModelState {
  const entries = items.map(item => [item.id, { version: 1, authoredRev: {}, ...item }]);
  return { ...model, elements: { ...model.elements, ...Object.fromEntries(entries) } };
}

export function opening(id = "WIN", offset = 1200, openingType = "window") {
  return { kind: "opening", id, mark: id, hostId: "H0-0-0", offset, openingType,
    position: { x: offset, y: 0 }, width: 1000, height: openingType === "door" ? 2000 : 1000 };
}
