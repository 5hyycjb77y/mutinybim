// SPDX-License-Identifier: Apache-2.0
/**
 * Does each plug on a piece of equipment line up with its place in the
 * enclosure? You name the pairs; a name alone never makes one. Both parts
 * need a connector there that looks outward: on the equipment, the mouth of
 * the plug, and on the enclosure, where that mouth belongs.
 *
 * It checks where a plug lands and which way it faces, and nothing else.
 */
import { defineScript, parts, units, type PartConnectorRead, type ScriptContext } from "@permitzip/bim-script";

/** The two boards in their boxes on Showcase sheet G-457. */
const SHOWCASE = [["showcase-plug-board-a", "showcase-plug-box-a"], ["showcase-plug-board-b", "showcase-plug-box-b"]] as const;
const ALLOWED = { mm: 0.1, degrees: 1 };
/** The kit reads each coordinate to 0.001 mm, so a distance between two is good to about 0.002 mm. */
const READ_TO = { mm: 0.002, degrees: 1e-6 };
const NOT_CHECKED = "Size and roll of the plug, the opening itself, wiring, how deep it goes in, tolerances, room under a lid, and the way in.";

/** To 0.001 mm, as the kit reads it: converting back to millimeters leaves noise far below that. */
const mm = (m: PartConnectorRead["x"]) => Math.round(units.in_(m, "mm") * 1000) / 1000;
const names = (text: string) => text.split(",").map((name) => name.trim()).filter(Boolean);

function read(ctx: ScriptContext, partId: string, connector: string) {
  const { x, y, elevation, direction } = parts.connectorAt(ctx, partId, connector);
  const at = [mm(x), mm(y), mm(elevation)], faces = [direction.x, direction.y, direction.z];
  if (![...at, ...faces].every(Number.isFinite) || Math.abs(Math.hypot(...faces) - 1) > 1e-6) throw new Error(`${connector} on ${partId} has no usable place or direction.`);
  return { at, faces };
}

function check(ctx: ScriptContext, equipmentId: string, connector: string, hostId: string, place: string) {
  try {
    if (equipmentId === hostId) throw new Error("Give two different parts: the equipment and its enclosure.");
    const plug = read(ctx, equipmentId, connector), home = read(ctx, hostId, place);
    const offByMm = Math.hypot(...plug.at.map((v, i) => v - (home.at[i] ?? NaN)));
    const along = plug.faces.reduce((sum, v, i) => sum + v * (home.faces[i] ?? NaN), 0);
    const turnedDeg = Math.acos(Math.max(-1, Math.min(1, along))) * 180 / Math.PI;
    // Too close to the limit to say either way is "unknown", never a pass.
    const result = offByMm > ALLOWED.mm + READ_TO.mm || turnedDeg > ALLOWED.degrees + READ_TO.degrees ? "fail"
      : offByMm <= ALLOWED.mm - READ_TO.mm && turnedDeg <= ALLOWED.degrees - READ_TO.degrees ? "pass" : "unknown";
    return { result, offByMm, turnedDeg, landsAtMm: plug.at, belongsAtMm: home.at, faces: plug.faces, shouldFace: home.faces };
  } catch (error) {
    return { result: "unknown", reason: error instanceof Error ? error.message : String(error) };
  }
}

export default defineScript({
  kind: "report",
  reads: { kinds: ["part", "part_type", "level"] },
  parameters: {
    equipment_id: { type: "text", label: "Equipment part ID (empty: the boards on Showcase G-457)", default: "", maxLength: 160 },
    equipment_connectors: { type: "text", label: "Its connector IDs, with commas between", default: "power, network, sensors", maxLength: 400 },
    host_id: { type: "text", label: "Enclosure part ID", default: "", maxLength: 160 },
    host_connectors: { type: "text", label: "The enclosure's connector IDs, in the same order", default: "power, network, sensors", maxLength: 400 },
  },
  run(ctx, values) {
    const own = values.equipment_id !== "" || values.host_id !== "";
    const pairs = own ? [[values.equipment_id, values.host_id] as const] : SHOWCASE;
    if (!own && !pairs.flat().every((id) => ctx.model.find(id))) {
      ctx.report("Open Showcase", "Use the two boards on G-457, or give the IDs of your own equipment and its enclosure.");
      return;
    }
    const plugs = names(values.equipment_connectors), places = names(values.host_connectors);
    if (plugs.length === 0 || plugs.length !== places.length) {
      ctx.report("Nothing checked", "Give one enclosure connector for each equipment connector, in the same order.");
      return;
    }
    for (const [equipmentId, hostId] of pairs) {
      const part = ctx.model.find(equipmentId);
      const name = (part?.kind === "part" && part.mark) || equipmentId;
      plugs.forEach((plug, i) => ctx.report(`${name} ${plug}`, check(ctx, equipmentId, plug, hostId, places[i] ?? "")));
    }
    ctx.report("Allowed", ALLOWED);
    ctx.report("Not checked", NOT_CHECKED);
  },
});
