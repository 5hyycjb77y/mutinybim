import { defineCalc } from "@permitzip/bim-pack/runtime";
import { fromCanonical, qty, to } from "@permitzip/bim-units";
import { z } from "zod";

const amount = z.number().nonnegative();
export const dropInput = z.strictObject({
  one_way_m: amount, resistance_ohm_per_km: amount, current_a: amount, source_v: z.number().positive(),
});
const loadInput = z.strictObject({
  loads: z.array(z.strictObject({ quantity: z.number().int().positive(), standby_a: amount, active_a: amount })).min(1),
  standby_h: amount, active_h: amount, reserve_factor: z.number().min(1), available_ah: amount,
});
export type RoundTripInput = z.input<typeof dropInput>;
export type LoadBatteryInput = z.input<typeof loadInput>;

function finite(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError("The computed quantity exceeds the finite numeric range.");
  return value;
}

/** Ohm's law for two equal lengths with a stated linear resistance. */
export function roundTripDrop(input: RoundTripInput) {
  const data = dropInput.parse(input);
  const distance = qty("length", data.one_way_m, "m");
  const resistancePerLength = qty("resistance_per_length", data.resistance_ohm_per_km, "ohm/km");
  const loop = fromCanonical("resistance", 2 * (distance * resistancePerLength));
  const drop = fromCanonical("voltage", loop * qty("current", data.current_a, "A"));
  return { loop_ohm: to(loop, "ohm"), drop_v: to(drop, "V"), drop_pct: finite(100 * (to(drop, "V") / data.source_v)) };
}

/** Sum simultaneous currents, then integrate the two disjoint, constant-load periods in hours. */
export function loadBattery(input: LoadBatteryInput) {
  const data = loadInput.parse(input);
  let standby_a = 0;
  let active_a = 0;
  for (const load of data.loads) {
    standby_a = finite(standby_a + load.quantity * load.standby_a);
    active_a = finite(active_a + load.quantity * load.active_a);
  }
  const demand_ah = finite(standby_a * data.standby_h + active_a * data.active_h);
  const required_ah = finite(demand_ah * data.reserve_factor);
  return { standby_a, active_a, demand_ah, required_ah, margin_ah: data.available_ah - required_ah };
}

const review = { severity: "info" as const, message: "Any life-safety application requires licensed professional review.", cite: [] };
const ohm = [{ source: "method" as const, code: "Ohm's law", edition: null, clause: "V = I R", text: "Ohm's law applied to equal outgoing and return resistances." }];
const charge = [{ source: "method" as const, code: "Charge balance", edition: null, clause: "Q = sum(I t)", text: "Charge is the integral of current over the two stated durations." }];

// The examples are deliberately fictional unit-test inputs. There are no catalog ratings or sizing defaults.
export const arithmeticCalcs = [
  defineCalc({
    id: "security.round_trip_drop", version: "0.1.0", domain: "security", title: "Round-trip conductor drop",
    summary: "Idealized voltage drop from explicit length, linear resistance, current and source voltage. Fictional example.",
    codeFamily: null, needsModel: false, input: dropInput,
    example: { one_way_m: 125, resistance_ohm_per_km: 8, current_a: 2.5, source_v: 20 },
    run(input) {
      const detail = roundTripDrop(input);
      return {
        detail, issues: [review],
        values: [
          { key: "loop_resistance", label: "Loop resistance", value: detail.loop_ohm, unit: "ohm", cite: ohm },
          { key: "drop", label: "Voltage drop", value: detail.drop_v, unit: "V", cite: ohm },
          { key: "drop_pct", label: "Drop as a share of source voltage", value: detail.drop_pct, unit: "%", cite: ohm },
        ],
        steps: [{ label: "Round trip", detail: "Multiply twice the one-way length by resistance per unit length, then multiply by current.", cite: ohm }],
      };
    },
  }),
  defineCalc({
    id: "security.load_battery", version: "0.1.0", domain: "security", title: "Load and battery charge balance",
    summary: "Integrates fictional standby and active loads over separate periods and compares a caller-supplied available capacity.",
    codeFamily: null, needsModel: false, input: loadInput,
    example: { loads: [{ quantity: 2, standby_a: 0.5, active_a: 1.5 }], standby_h: 3, active_h: 0.5, reserve_factor: 2, available_ah: 18 },
    run(input) {
      const detail = loadBattery(input);
      return {
        detail, issues: [review],
        values: [
          { key: "standby", label: "Standby current", value: detail.standby_a, unit: "A", cite: charge },
          { key: "active", label: "Active current", value: detail.active_a, unit: "A", cite: charge },
        ],
        steps: [{ label: "Charge balance", detail: "Multiply each simultaneous current total by its duration in hours. Sum both charges and apply the supplied reserve factor.", cite: charge }],
      };
    },
  }),
];
