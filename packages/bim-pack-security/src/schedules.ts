import { catalogElementId, formScheduleSupport } from "@permitzip/bim-kernel";
import type { FormScheduleDef, ModelState, PackReadDef } from "@permitzip/bim-pack/runtime";
import { buildSecuritySchedules, inventoryRecords, type HardwareRow, type SecuritySchedules, type TerminationRow } from "./inventory";

const cache = new WeakMap<ModelState["elements"], SecuritySchedules>();
function schedulesOf(elements: ModelState["elements"]): SecuritySchedules {
  const cached = cache.get(elements);
  if (cached) return cached;
  const result = buildSecuritySchedules(inventoryRecords(elements));
  cache.set(elements, result);
  return result;
}
export const schedulesRead: PackReadDef = {
  id: "security.schedules", label: "Security hardware and logical terminations",
  run: model => schedulesOf(model.elements),
};

function form<T extends HardwareRow | TerminationRow>(
  kind: string, name: string, columns: readonly (keyof T & string)[], rowsOf: (schedules: SecuritySchedules) => readonly T[],
): FormScheduleDef {
  return {
    kind, label: name,
    template: {
      name, title: name, header: { fields: [], columns: 1 }, notes: [],
      body: { layout: "rows", columns: columns.map(key => ({ heading: key.toUpperCase(), value: "{" + key + "}" })) },
    },
    evaluate(model, definition) {
      const result = schedulesOf(model.elements);
      if (!result.ok) return formScheduleSupport.empty(definition, definition.template.title, "Inventory graph validation failed. Read security.schedules for counts.");
      return formScheduleSupport.listForm(model, definition, rowsOf(result).map(row => ({
        ids: [catalogElementId("security.device", row.device)],
        value: path => columns.includes(path as keyof T & string) ? String(row[path as keyof T]) : "",
      })));
    },
  };
}

export const inventoryForms = [
  form<HardwareRow>("security.hardware", "Hardware schedule", ["device", "name", "opening", "zone"], result => result.hardware),
  form<TerminationRow>("security.terminations", "Logical termination schedule", ["panel", "point", "device", "supply"], result => result.terminations),
];
