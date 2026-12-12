// SPDX-License-Identifier: Apache-2.0
import { elementsOfKind, type ModelState } from "@permitzip/bim-kernel";
import { convert } from "@permitzip/bim-units";
import type { Inputs } from "./heat-loss";

export type Pump = { reason: string } | { mark: string; watts: number; differenceW: number; source: string };

/**
 * Chester's outdoor unit is X-HP. Not the pad, the disconnect or an
 * electrical load. Read one explicitly authored performance point at a
 * time. A partial instance override cannot borrow test conditions from
 * another rating on the type. No guessed units or extrapolation.
 */
export function comparePump(model: ModelState, input: Inputs, totalW: number | null): Pump {
  if (totalW === null || !Number.isFinite(totalW)) return { reason: "Whole-house estimate incomplete." };
  const pumps = elementsOfKind(model.elements, "part").filter(p => p.mark === "X-HP" && !p.planned);
  if (pumps.length !== 1) return { reason: "Need one placed X-HP unit." };
  const p = pumps[0], type = model.elements[p.typeId];
  if (type?.kind !== "part_type") return { reason: "Heat-pump type missing." };
  // First two names match the mechanical vendor schedule. Other names are
  // optional explicit Chester parameters; no schema or model writes.
  const capacity = { heating_mbh: "MBH", heat_output_mbh: "MBH", heating_capacity_w: "W", heating_capacity_btuh: "Btu/h" } as const;
  const names = Object.keys(capacity) as (keyof typeof capacity)[];
  const keys = [...names, "heating_outdoor_c", "heating_indoor_c"];
  const instance = keys.some(k => Object.hasOwn(p.values ?? {}, k));
  const values = (instance ? p.values : type.definition?.typeValues) ?? {};
  const set = names.filter(k => Object.hasOwn(values, k));
  const key = set[0], output = values[key];
  if (set.length !== 1 || typeof output !== "number" || !Number.isFinite(output) || output <= 0) {
    return { reason: "Need one positive rated heating output with units. Electrical input is not heat output." };
  }
  const matches = (n: unknown, c: number) => typeof n === "number" && Math.abs(n - c) < 1e-6;
  if (!matches(values.heating_outdoor_c, input.outdoor) || !matches(values.heating_indoor_c, input.indoor)) {
    return { reason: "Need a rating at both design temperatures. No interpolation." };
  }
  const watts = convert(output, capacity[key], "W");
  if (!Number.isFinite(watts)) return { reason: "Rating outside range." };
  return { mark: p.mark, watts, differenceW: watts - totalW, source: (instance ? "part" : "type") + " · " + key };
}
