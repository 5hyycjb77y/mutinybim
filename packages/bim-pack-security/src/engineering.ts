import { defineCalc, type PackReadDef } from "@permitzip/bim-pack/runtime";
import { z } from "zod";
import { loadBattery, roundTripDrop } from "./arithmetic";
const source = z.string().trim().min(1);
const positive = z.number().positive(),
  amount = z.number().nonnegative();
const candidate = z.strictObject({
  id: source,
  area_mm2: positive,
  resistance_ohm_per_km: positive
});
export const screenInput = z.strictObject({
  length_m: amount,
  length_convention: z.enum(["one_way", "loop"]),
  steady_a: amount,
  peak_inrush_a: amount,
  supply_v: positive,
  minimum_steady_v: positive,
  minimum_inrush_v: positive,
  maximum_steady_drop_v: amount.optional(),
  maximum_inrush_drop_v: amount.optional(),
  table: z.strictObject({
    source,
    assumptions: source,
    reviewed: z.literal(true),
    candidates: z.array(candidate).min(1)
  })
}).superRefine((v, ctx) => {
  if (v.peak_inrush_a < v.steady_a) ctx.addIssue({
    code: "custom",
    path: ["peak_inrush_a"],
    message: "Peak current must include the steady load."
  });
  const ids = new Set<string>(),
    areas = new Set<number>();
  for (const row of v.table.candidates) {
    if (ids.has(row.id) || areas.has(row.area_mm2)) {
      ctx.addIssue({
        code: "custom",
        path: ["table", "candidates"],
        message: "Candidate identifiers and cross-sectional areas must be unambiguous."
      });
      break;
    }
    ids.add(row.id);
    areas.add(row.area_mm2);
  }
});
export const supplyInput = z.strictObject({
  source,
  loads: z.array(z.strictObject({
    quantity: z.number().int().positive(),
    standby_a: amount,
    active_a: amount,
    inrush_a: amount
  }).refine(l => l.inrush_a >= Math.max(l.standby_a, l.active_a), "Peak current must include active and standby loads.")).min(1),
  standby_h: amount,
  active_h: amount,
  reserve_factor: z.number().min(1),
  available_ah: amount,
  steady_capacity_a: amount,
  peak_capacity_a: amount
});
export type ConductorScreenInput = z.input<typeof screenInput>;
export type SupplyMarginInput = z.input<typeof supplyInput>;
const review = "licensed_review_required" as const;
const within = (margin: number, scale: number) => margin >= -8 * Number.EPSILON * Math.max(1, Math.abs(scale));
const unknownResult = (reasons: string[]) => ({
  status: "could_not_verify" as const,
  reasons,
  review
});
function reasons(err: z.ZodError) {
  return err.issues.map(i => (i.path.join(".") || "inputs") + " — " + i.message);
}
function point(current_a: number, resistance: number, supply_v: number, min_v: number, maxDrop: number | undefined) {
  const drop_v = resistance * current_a,
    terminal_v = supply_v - drop_v,
    margin_v = terminal_v - min_v;
  const drop_margin_v = maxDrop === undefined ? null : maxDrop - drop_v;
  if (![drop_v, terminal_v, margin_v, drop_margin_v ?? 0].every(Number.isFinite)) throw new RangeError("Result exceeds finite numeric range.");
  const meets = within(margin_v, supply_v) && (drop_margin_v === null || within(drop_margin_v, maxDrop!));
  return {
    current_a,
    drop_v,
    terminal_v,
    margin_v,
    drop_margin_v,
    meets
  };
}
/** Area orders only the caller's reviewed set. The screen checks terminal voltage and optional drop constraints. */
export function screenConductorCandidates(raw: unknown) {
  const result = screenInput.safeParse(raw);
  if (!result.success) return unknownResult(reasons(result.error));
  const inputs = result.data,
    one_way_m = inputs.length_m / (inputs.length_convention === "loop" ? 2 : 1);
  try {
    const candidates = [...inputs.table.candidates].sort((a, b) => a.area_mm2 - b.area_mm2).map(row => {
      const {
        loop_ohm
      } = roundTripDrop({
        one_way_m,
        resistance_ohm_per_km: row.resistance_ohm_per_km,
        current_a: inputs.steady_a,
        source_v: inputs.supply_v
      });
      const steady = point(inputs.steady_a, loop_ohm, inputs.supply_v, inputs.minimum_steady_v, inputs.maximum_steady_drop_v);
      const inrush = point(inputs.peak_inrush_a, loop_ohm, inputs.supply_v, inputs.minimum_inrush_v, inputs.maximum_inrush_drop_v);
      return {
        ...row,
        loop_ohm,
        steady,
        inrush,
        status: steady.meets && inrush.meets ? "pass" as const : "fail" as const
      };
    });
    const selected = candidates.find(row => row.status === "pass")?.id ?? null;
    return {
      status: selected === null ? "fail" as const : "pass" as const,
      selected,
      inputs,
      candidates,
      review,
      source: inputs.table.source,
      units: {
        length: "m",
        area: "mm²",
        linear_resistance: "Ω/km",
        loop_resistance: "Ω",
        current: "A",
        voltage: "V"
      },
      assumptions: [inputs.table.assumptions, "Equal outbound and return resistance. Currents represent the entire supplied run."],
      method: "Loop resistance times current at each load point. Select the smallest supplied area meeting both modeled voltage limits.",
      scope: "Modeled voltage drop only. Ampacity and code approval require separate review."
    };
  } catch (error) {
    if (error instanceof Error) return unknownResult(["Numerical range exceeded in circuit evaluation."]);
    throw error;
  }
}
export function evaluateSupplyMargins(raw: unknown) {
  const parsed = supplyInput.safeParse(raw);
  if (!parsed.success) return unknownResult(reasons(parsed.error));
  const v = parsed.data;
  try {
    const charge = loadBattery({
      loads: v.loads.map(({
        quantity,
        active_a,
        standby_a
      }) => ({
        quantity,
        active_a,
        standby_a
      })),
      active_h: v.active_h,
      standby_h: v.standby_h,
      reserve_factor: v.reserve_factor,
      available_ah: v.available_ah
    });
    const peak_a = v.loads.reduce((a, l) => a + l.quantity * l.inrush_a, 0);
    if (!Number.isFinite(peak_a)) return unknownResult(["Peak current exceeds finite arithmetic range."]);
    const steady_margin_a = v.steady_capacity_a - Math.max(charge.standby_a, charge.active_a),
      peak_margin_a = v.peak_capacity_a - peak_a;
    const pass = within(steady_margin_a, v.steady_capacity_a) && within(peak_margin_a, v.peak_capacity_a) && within(charge.margin_ah, v.available_ah);
    return {
      status: pass ? "pass" as const : "fail" as const,
      inputs: v,
      review,
      source: v.source,
      detail: {
        ...charge,
        peak_a,
        steady_margin_a,
        peak_margin_a
      },
      units: {
        current: "A",
        time: "h",
        charge: "Ah"
      },
      method: "Sum simultaneous load currents and integrate current over the two specified periods.",
      assumptions: ["Peak currents coincide.", "Active and standby periods are disjoint.", "Supplied available charge is usable capacity for the modeled conditions."]
    };
  } catch (error) {
    if (error instanceof Error) return unknownResult(["Numerical range exceeded in supply evaluation."]);
    throw error;
  }
}
const notice = {
  severity: "info" as const,
  message: "Any life-safety application requires licensed professional review.",
  cite: []
};
const sampleSource = "Fictional unit-test inputs";
export const engineeringCalcs = [defineCalc({
  id: "security.conductor_screen",
  version: "0.1.0",
  domain: "security",
  title: "Conductor voltage-drop screening",
  summary: "Screen reviewed resistance candidates at steady load and peak inrush.",
  codeFamily: null,
  needsModel: false,
  input: screenInput,
  example: {
    length_m: 125,
    length_convention: "one_way",
    steady_a: 2,
    peak_inrush_a: 4,
    supply_v: 20,
    minimum_steady_v: 18,
    minimum_inrush_v: 16,
    table: {
      source: sampleSource,
      reviewed: true,
      assumptions: "Fictional resistance.",
      candidates: [{
        id: "Fixture",
        area_mm2: 2,
        resistance_ohm_per_km: 4
      }]
    }
  },
  run(inputs) {
    const detail = screenConductorCandidates(inputs);
    return {
      detail,
      issues: [notice],
      steps: [],
      values: detail.status === "could_not_verify" ? [] : detail.candidates.flatMap(c => [{
        key: c.id + "_steady",
        label: c.id + " steady terminal margin",
        value: c.steady.margin_v,
        unit: "V" as const,
        cite: []
      }, {
        key: c.id + "_peak",
        label: c.id + " peak terminal margin",
        value: c.inrush.margin_v,
        unit: "V" as const,
        cite: []
      }])
    };
  }
}), defineCalc({
  id: "security.supply_margins",
  version: "0.1.0",
  domain: "security",
  title: "Supply and battery margins",
  summary: "Compare simultaneous loads with stated continuous and peak capacity and integrated standby demand.",
  codeFamily: null,
  needsModel: false,
  input: supplyInput,
  example: {
    source: sampleSource,
    loads: [{
      quantity: 2,
      standby_a: 0.5,
      active_a: 2,
      inrush_a: 3
    }],
    standby_h: 3,
    active_h: 0.5,
    reserve_factor: 2,
    available_ah: 10,
    steady_capacity_a: 4,
    peak_capacity_a: 6
  },
  run(inputs) {
    const detail = evaluateSupplyMargins(inputs);
    return {
      detail,
      issues: [notice],
      steps: [],
      values: detail.status === "could_not_verify" ? [] : [{
        key: "steady_margin",
        label: "Steady supply margin",
        value: detail.detail.steady_margin_a,
        unit: "A" as const,
        cite: []
      }, {
        key: "peak_margin",
        label: "Peak supply margin",
        value: detail.detail.peak_margin_a,
        unit: "A" as const,
        cite: []
      }]
    };
  }
})];
export const engineeringReads: readonly PackReadDef[] = [{
  id: "security.conductor_screen",
  label: "Screen supplied conductors",
  run: (_m, input) => screenConductorCandidates(input)
}, {
  id: "security.supply_margins",
  label: "Evaluate supply margins",
  run: (_m, input) => evaluateSupplyMargins(input)
}];
