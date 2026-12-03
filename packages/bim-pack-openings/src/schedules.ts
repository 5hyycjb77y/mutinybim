/** The door hardware schedule (a library schedule template) and the hardware-set form schedule. */
import { catalogRecords, formScheduleSupport, type FormScheduleDef, type FormScheduleDefinition, type FormTemplate, type ModelState, type ScheduleDefinitionV2 } from "@permitzip/bim-kernel";
import type { LibraryRow } from "@permitzip/bim-pack/runtime";
import { DOOR_SCHEDULE_KEY, DOOR_SCHEDULE_TEMPLATE_ID, HARDWARE_SET_FORM_KIND, HARDWARE_SET_KEY, HARDWARE_SET_TYPE } from "./ids";

const DOOR_SCHEDULE_DEFINITION: ScheduleDefinitionV2 = {
  name: "Door hardware schedule",
  source: { kind: "classes", classes: ["arch.door"], includeSubclasses: true },
  columns: [
    { id: "mark", kind: "field", path: "mark", heading: "MARK" },
    { id: "type", kind: "field", path: "type", heading: "TYPE" },
    { id: "width", kind: "field", path: "width", heading: "WIDTH" },
    { id: "height", kind: "field", path: "height", heading: "HEIGHT" },
    { id: "fire_rating", kind: "field", path: "fire_rating", heading: "RATING" },
    { id: "handing", kind: "field", path: "handing", heading: "HANDING" },
    { id: "swing", kind: "field", path: "swing", heading: "OPERATION" },
    { id: HARDWARE_SET_KEY, kind: "field", path: HARDWARE_SET_KEY, heading: "HARDWARE SET" },
  ],
  filters: [],
  sort: [{ path: "mark", direction: "asc" }],
  groups: [],
  grandTotals: false,
  itemize: true,
  presentation: { kind: "list" },
  display: { textSizeMm: 2.5, emptyText: "NONE" },
};

export const DOOR_SCHEDULE: LibraryRow & { readonly item: { readonly id: string; readonly definition: ScheduleDefinitionV2 } } = {
  section: "scheduleTemplates",
  item: {
    id: DOOR_SCHEDULE_TEMPLATE_ID,
    revision: 1,
    key: DOOR_SCHEDULE_KEY,
    name: "Door hardware schedule",
    discipline: "architecture",
    description: "Every door with its rating, handing, operation and the hardware set it names (Openings add-on).",
    definition: DOOR_SCHEDULE_DEFINITION,
  },
};

const FIELDS = ["id", "name", "closingDevice", "latching", "holdOpen", "pairHardware", "handed"] as const;

export const HARDWARE_SET_TEMPLATE: FormTemplate = {
  name: "Hardware sets",
  title: "HARDWARE SETS",
  header: { columns: 1, fields: [] },
  body: {
    layout: "rows",
    columns: [
      { heading: "SET", value: "{id}", align: "left" },
      { heading: "NAME", value: "{name}", align: "left" },
      { heading: "CLOSING", value: "{closingDevice}" },
      { heading: "LATCHING", value: "{latching}" },
      { heading: "HOLD-OPEN", value: "{holdOpen}" },
      { heading: "PAIR", value: "{pairHardware}" },
      { heading: "HANDED", value: "{handed}" },
    ],
  },
  notes: [],
};

function evaluateHardwareSets(model: Pick<ModelState, "elements">, def: FormScheduleDefinition) {
  const rows = catalogRecords(model, HARDWARE_SET_TYPE).map((r) => {
    const entry = r.entry as unknown as Readonly<Record<string, unknown>>;
    const map = new Map<string, string>(FIELDS.map((f) => [f, typeof entry[f] === "string" ? (entry[f] as string) : ""]));
    return { ids: [r.id as string], value: (path: string) => map.get(path) ?? "" };
  });
  return formScheduleSupport.listForm(model, def, rows);
}

export const HARDWARE_SET_FORM: FormScheduleDef = {
  kind: HARDWARE_SET_FORM_KIND,
  label: "Hardware sets (Openings)",
  evaluate: evaluateHardwareSets,
  template: HARDWARE_SET_TEMPLATE,
};
