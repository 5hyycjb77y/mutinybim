import { z } from "zod";
import { safetyModel } from "./safety-observations";
import { dropInput } from "./arithmetic";
import { screenInput, supplyInput } from "./engineering";
import { modelSceneSchema } from "./model-coverage";
import { sceneSchema } from "./coverage";
import type { CatalogEntryTypeRow, ModelState } from "@permitzip/bim-pack/runtime";
import { catalogKey, catalogRecords } from "@permitzip/bim-kernel";

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/).transform(catalogKey);
const fields = { id, name: z.string().trim().min(1).max(120) };
const zone = z.object({ ...fields, type: z.literal("security.zone"), coverage: sceneSchema.optional() });
const opening = z.object({ ...fields, type: z.literal("security.opening"), zoneId: id, safetyModel: safetyModel.optional(), coverage: sceneSchema.optional(), modelScene: modelSceneSchema.optional() });
const supply = z.object({ ...fields, type: z.literal("security.supply"), dropCheck: dropInput.extend({maximum_drop_pct:z.number().nonnegative()}).optional(),
  conductorScreen: screenInput.optional(), supplyCheck: supplyInput.optional() });
const panel = z.object({ ...fields, type: z.literal("security.panel"), supplyId: id, terminationRegister: z.array(z.strictObject({device:id,point:id})).optional() });
const device = z.object({ ...fields, type: z.literal("security.device"), openingId: id, panelId: id, point: id });
export const record = z.discriminatedUnion("type", [zone, opening, supply, panel, device]);

export type SecurityRecord = z.infer<typeof record>;
type RecordKind = SecurityRecord["type"];
type InventoryEntries = { [K in RecordKind]: Extract<SecurityRecord, { type: K }> };

declare module "@permitzip/bim-kernel" {
  interface CatalogEntryTypes extends InventoryEntries {}
}

const labels: Record<RecordKind, string> = {
  "security.zone": "Security zone", "security.opening": "Modeled opening", "security.supply": "Modeled supply",
  "security.panel": "Modeled panel", "security.device": "Modeled device",
};

function referenceTo(target: RecordKind, entry: SecurityRecord) {
  if (entry.type === "security.device") {
    if (target === "security.panel") return { field: "panelId", id: entry.panelId };
    if (target === "security.opening") return { field: "openingId", id: entry.openingId };
  }
  if (target === "security.zone" && entry.type === "security.opening") return { field: "zoneId", id: entry.zoneId };
  if (target === "security.supply" && entry.type === "security.panel") return { field: "supplyId", id: entry.supplyId };
  return undefined;
}

const types = record.options.map(schema => schema.shape.type.value);
export function inventoryRecords(elements: ModelState["elements"]): SecurityRecord[] {
  const records: SecurityRecord[] = [];
  for (const type of types) {
    for (const item of catalogRecords({ elements }, type)) records.push(item.entry);
  }
  return records;
}

export const inventoryTypes: readonly CatalogEntryTypeRow[] = record.options.map(schema => {
  const type = schema.shape.type.value;
  return {
    type, label: labels[type], idPrefix: type.replace(".", "_"), schema: schema.strict(),
    nameOf: entry => "id" in entry && typeof entry.id === "string" ? entry.id : "",
    references: {
      plural: "inventory records",
      find(elements, key) {
        const uses = [];
        for (const entryType of types) {
          for (const item of catalogRecords({ elements }, entryType)) {
            const parsed = record.safeParse(item.entry);
            const ref = parsed.success ? referenceTo(type, parsed.data) : undefined;
            if (ref && catalogKey(ref.id) === key) uses.push({ id: item.id, name: item.entry.id });
          }
        }
        return uses;
      },
      rename(element, name) {
        if (element.kind !== "service_catalog") return null;
        const parsed = record.safeParse(element.entry);
        if (!parsed.success) return null;
        const ref = referenceTo(type, parsed.data);
        return ref ? { element: { ...element, entry: { ...element.entry, [ref.field]: catalogKey(name) } } } : null;
      },
    },
  };
});

export interface HardwareRow {
  readonly device: string;
  readonly name: string;
  readonly opening: string;
  readonly zone: string;
}
export interface TerminationRow {
  readonly device: string;
  readonly panel: string;
  /** A logical point identifier within its panel. */
  readonly point: string;
  readonly supply: string;
}
export interface InventoryDiagnostics {
  readonly invalidRecords: number;
  readonly duplicateIds: number;
  readonly missingReferences: number;
  readonly wrongKindReferences: number;
  readonly conflictingPoints: number;
}
export interface SecuritySchedules {
  readonly ok: boolean;
  readonly diagnostics: InventoryDiagnostics;
  readonly hardware: readonly HardwareRow[];
  readonly terminations: readonly TerminationRow[];
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Each relationship is stored once. Both schedules project the same inventory graph. */
export function buildSecuritySchedules(records: readonly unknown[]): SecuritySchedules {
  const nodes = new Map<string, SecurityRecord>();
  const diagnostics = { invalidRecords: 0, duplicateIds: 0, missingReferences: 0, wrongKindReferences: 0, conflictingPoints: 0 };
  for (const candidate of records) {
    const parsed = record.safeParse(candidate);
    if (!parsed.success) diagnostics.invalidRecords++;
    else if (nodes.has(parsed.data.id)) diagnostics.duplicateIds++;
    else nodes.set(parsed.data.id, parsed.data);
  }

  // A duplicate makes a join ambiguous. Never choose one duplicate by input order.
  if (diagnostics.invalidRecords || diagnostics.duplicateIds) return { ok: false, diagnostics, hardware: [], terminations: [] };

  function checkRef(id: string, kind: RecordKind): void {
    const target = nodes.get(id);
    if (!target) diagnostics.missingReferences++;
    else if (target.type !== kind) diagnostics.wrongKindReferences++;
  }
  const pointsByPanel = new Map<string, Set<string>>();
  const hardware: HardwareRow[] = [];
  const terminations: TerminationRow[] = [];
  for (const node of nodes.values()) {
    switch (node.type) {
      case "security.opening": checkRef(node.zoneId, "security.zone"); break;
      case "security.panel": checkRef(node.supplyId, "security.supply"); break;
      case "security.device": {
        checkRef(node.openingId, "security.opening");
        checkRef(node.panelId, "security.panel");
        const points = pointsByPanel.get(node.panelId) ?? new Set<string>();
        if (points.has(node.point)) diagnostics.conflictingPoints++;
        points.add(node.point);
        pointsByPanel.set(node.panelId, points);
        const host = nodes.get(node.openingId);
        const controller = nodes.get(node.panelId);
        if (host?.type === "security.opening" && controller?.type === "security.panel") {
          hardware.push({ device: node.id, name: node.name, opening: host.id, zone: host.zoneId });
          terminations.push({ device: node.id, panel: controller.id, point: node.point, supply: controller.supplyId });
        }
        break;
      }
    }
  }
  const ok = Object.values(diagnostics).every(count => count === 0);
  if (!ok) return { ok, diagnostics, hardware: [], terminations: [] };
  hardware.sort((a, b) => compare(a.opening, b.opening) || compare(a.device, b.device));
  terminations.sort((a, b) => compare(a.panel, b.panel) || compare(a.point, b.point));
  return { ok, diagnostics, hardware, terminations };
}
