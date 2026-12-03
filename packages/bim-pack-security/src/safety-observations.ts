import { z } from "zod";
import { exploreStates, MAX_STATES, type AbstractMachine } from "./explorer";
const index = z.number().int().nonnegative();
const mode = z.strictObject({
  next: z.array(index).max(64),
  motorRunning: z.boolean(),
  releaseConfirmed: z.boolean(),
  freeEgress: z.boolean(),
  faulted: z.boolean(),
  activeClaims: index,
  authorized: z.boolean()
});
export const safetyModel = z.strictObject({
  initial: index,
  closed: z.boolean(),
  modes: z.array(mode).min(1).max(MAX_STATES),
  stateLimit: z.number().int().min(1).max(MAX_STATES).optional()
}).superRefine((model, ctx) => {
  if (model.initial >= model.modes.length || model.modes.some(s => s.next.some(i => i >= model.modes.length))) {
    ctx.addIssue({
      code: "custom",
      message: "The initial mode and successor indices must resolve within the supplied model."
    });
  }
});
export function checkObservations(m: z.output<typeof safetyModel>) {
  const width = m.modes.reduce((n, s) => Math.max(n, s.next.length), 0);
  const machine: AbstractMachine<number> = {
    initial: m.initial,
    events: Array.from({
      length: width
    }, (_, i) => String(i)),
    step: (i, e) => m.modes[i]!.next[Number(e)],
    invariants: [{
      id: "motor_release",
      holds: i => !m.modes[i]!.motorRunning || m.modes[i]!.releaseConfirmed && !m.modes[i]!.faulted
    }, {
      id: "emergency_egress",
      holds: i => m.modes[i]!.freeEgress
    }, {
      id: "interlock_integrity",
      holds: i => m.modes[i]!.activeClaims <= 1 && (m.modes[i]!.activeClaims === 0 || m.modes[i]!.authorized)
    }]
  };
  const result = exploreStates(machine, m.stateLimit);
  return {
    complete: result.complete && m.closed,
    properties: result.properties.map(p => ({
      ...p,
      status: p.status === "pass" && !m.closed ? "unknown" as const : p.status
    }))
  };
}
