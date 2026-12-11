import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { parts, units } from "@permitzip/bim-script";
import { House } from "../house";
import { type Run } from "../kitchen";
import { kitchenCommands } from "../kitchen-model";
import type { Saved } from "../store";

export function blankKitchen(): ModelState {
  return { modelId: "kitchen-compare-fixture", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
}

/** Cabinet panels, trim, counter and dishwasher use the same builder as the Kitchen tab, on a synthetic layout. */
function kitchen(sinkWidth: number, { wye = true, wyeAt = 67.35, pinch = false }: { wye?: boolean; wyeAt?: number; pinch?: boolean } = {}): ModelState {
  const built = new House(blankKitchen());
  const commands: object[] = [{ type: "create_level", levelId: "lvl-1", name: "Level 1", elevationMm: 0 }];
  const block = (mark: string, x: number, y: number, z: number, width: number) => {
    const p = parts.part(mark, { type: "Synthetic probe", category: mark === "P-WYE" ? "pipe_accessory" : "generic" });
    p.box({ length: units.in(width), width: units.in(width), height: units.in(5) });
    commands.push({
      type: "place_part", partId: "part-" + mark.toLowerCase(), typeId: "type-" + mark.toLowerCase(),
      partType: p.build(), levelId: "lvl-1", mark,
      position: { x: x * 25.4, y: y * 25.4 }, offsetMm: z * 25.4,
    });
  };
  if (wye) block("P-WYE", wyeAt, 12, 10, 2);
  if (pinch) block("DW-PROBE", 12, 112, 10, 4);
  const start = built.run(commands); if ("error" in start) throw new Error(start.error);
  const run: Run = {
    id: "N", name: "Sink wall", start: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, front: { x: 0, y: 1 },
    length: 96, fillerAt: "end", uppers: false, anchors: [{ kind: "sink", at: 48 }],
    sinkCut: { from: 32.25, to: 63.75, out0: 4, out1: 20 },
    items: [{ kind: "filler", w: 48 - sinkWidth / 2 }, { kind: "sink", w: sinkWidth }, { kind: "base", w: 48 - sinkWidth / 2 }],
  };
  const bay: Run = {
    id: "P", name: "Peninsula", start: { x: 0, y: 2.54 }, dir: { x: 1, y: 0 }, front: { x: 0, y: 1 },
    length: 48, fillerAt: "end", uppers: false,
    items: [{ kind: "dw", w: 24, model: "DW-24-BI" }, { kind: "base", w: 24 }],
  };
  const out = built.run(kitchenCommands(start.state, [run, bay], "flat").commands, start.state);
  if ("error" in out) throw new Error(out.error);
  return out.state;
}

export function demoKitchenOptions(): Saved["options"] {
  const savedAt = "2026-12-11T12:00:00Z";
  return {
    A: { note: "Ninety centimetres", state: kitchen(35.43, { pinch: true }), savedAt },
    B: { note: "One metre", state: kitchen(39.37), savedAt },
    C: { note: "One twenty", state: kitchen(47.24), savedAt },
  };
}

export function noWyeOption(): Saved["options"] {
  return { B: { note: "Missing fitting", state: kitchen(39.37, { wye: false }), savedAt: "2026-12-11T12:00:00Z" } };
}

export function movedWyeOption(): Saved["options"] {
  return { B: { note: "Fitting moved", state: kitchen(39.37, { wyeAt: 55 }), savedAt: "2026-12-11T12:00:00Z" } };
}
