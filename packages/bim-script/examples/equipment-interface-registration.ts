// SPDX-License-Identifier: Apache-2.0
import { defineScript, parts, units, type PartConnectorRead, type ScriptContext } from "@permitzip/bim-script";

// Check one explicitly paired physical interface against its enclosure reference.
// Reference faces are CO-oriented, not opposing mating connectors. This does not
// establish a connection, a solid aperture or a removal path.
const mm = (m: Parameters<typeof units.in_>[0]) => units.in_(m, "mm");
// The kit reads to 0.001 mm; converting back leaves noise far below that.
const read3 = (m: Parameters<typeof mm>[0]) => Math.round(mm(m) * 1000) / 1000;
const point = (c: PartConnectorRead) => [read3(c.x), read3(c.y), read3(c.elevation)];
const vector = (c: PartConnectorRead) => [c.direction.x, c.direction.y, c.direction.z];
const finite = (a: number[]) => a.every(Number.isFinite);

function read(ctx: ScriptContext, id: string, interfaceId: string) {
  const part = ctx.model.get(id);
  if (part.kind !== "part") throw new Error("Expected a placed part");
  const type = ctx.model.get(part.typeId);
  if (type.kind !== "part_type") throw new Error("Expected part type");
  const level = ctx.model.get(part.levelId);
  if (level.kind !== "level") throw new Error("Expected authored level");
  const port = parts.connectorAt(ctx, id, interfaceId);
  return {
    partId: part.id, partVersion: part.version, typeId: type.id, typeVersion: type.version,
    levelId: level.id, levelVersion: level.version, connectorId: port.connectorId,
    pointMm: point(port), outward: vector(port),
    baseMm: mm(port.part.baseElevation), rotationDeg: port.part.rotationDeg,
    mount: part.mount ?? "as_drawn",
    // These readings identify the checked geometry. Numeric revision alone
    // is never a portable authorization to reuse a prior pass.
  };
}

export default defineScript({
  kind: "report",
  reads: { kinds: ["part", "part_type", "level"] },
  parameters: {
    equipment_id: { type: "text", label: "Exact equipment part ID", default: "equipment", maxLength: 160 },
    equipment_interface: { type: "text", label: "Equipment connector ID", default: "interface", maxLength: 80 },
    host_id: { type: "text", label: "Exact enclosure reference part ID", default: "host", maxLength: 160 },
    host_interface: { type: "text", label: "Enclosure reference connector ID", default: "interface", maxLength: 80 },
  },
  run(ctx, values) {
    const scope = { unit: "mm", frame: "project-z-up", orientation: "co-oriented outward", modelRevision: ctx.model.revision };
    const tolerance = { positionMm: 0.1, angleDeg: 1, positionReadUncertaintyMm: 0.002 };
    const limitation = "Point and outward-axis registration only; physical aperture, width/roll, coverage, clearances, source file revision and manufacturing unknown.";
    try {
      if (values.equipment_id === values.host_id) throw new Error("Distinct equipment and host are required");
      const equipment = read(ctx, values.equipment_id, values.equipment_interface);
      const host = read(ctx, values.host_id, values.host_interface);
      if (!finite([...equipment.pointMm, ...host.pointMm, ...equipment.outward, ...host.outward])) throw new Error("Non-finite frame");
      const en = Math.hypot(...equipment.outward), hn = Math.hypot(...host.outward);
      if (Math.abs(en - 1) > 1e-6 || Math.abs(hn - 1) > 1e-6) throw new Error("Unavailable unit outward direction");
      const separationMm = Math.hypot(...equipment.pointMm.map((x, i) => x - host.pointMm[i]!));
      const outwardDot = equipment.outward.reduce((sum, x, i) => sum + x * host.outward[i]!, 0) / (en * hn);
      const angleDeg = Math.acos(Math.max(-1, Math.min(1, outwardDot))) * 180 / Math.PI;
      // The kit rounds each world-coordinate component to 0.001 mm; the
      // conservative distance uncertainty is 2 micrometres, not zero.
      const e = tolerance.positionReadUncertaintyMm;
      const status = separationMm - e > tolerance.positionMm || angleDeg > tolerance.angleDeg + 1e-7
        ? "fail" : separationMm + e <= tolerance.positionMm && angleDeg < tolerance.angleDeg - 1e-7
          ? "pass" : "unknown";
      ctx.report("Interface registration", { scope, tolerance, equipment, host, separationMm, outwardDot, angleDeg, status, limitation });
    } catch (error) {
      ctx.report("Interface registration", {
        scope, tolerance, status: "unknown", reason: error instanceof Error ? error.message : String(error), limitation,
      });
    }
  },
});
