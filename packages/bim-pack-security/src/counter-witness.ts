import { z } from "zod";
import { MAX_STATES } from "./explorer";
const integer = z.number().int().nonnegative();
const input = z.strictObject({
  maximum: integer,
  target: integer,
  increments: z.array(z.number().int().positive()).min(1),
  stateLimit: z.number().int().min(1).max(MAX_STATES).optional()
}).refine(x => x.target <= x.maximum, "Target must fit the counter range.");
export type CounterWitness = {
  status: "found";
  values: number[];
} | {
  status: "unreachable";
} | {
  status: "unknown";
  reason: "state_limit";
};

/** A shortest addition chain in a bounded integer graph with fixed increments.
 * This entry point only accepts numeric arithmetic parameters. */
export function shortestCounterWitness(args: z.input<typeof input>): CounterWitness {
  const {
    maximum,
    target,
    increments,
    stateLimit = MAX_STATES
  } = input.parse(args);
  const steps = [...new Set(increments)].sort((a, b) => a - b);
  const queue = [0],
    predecessor = new Map<number, number | null>([[0, null]]);
  let truncated = false;
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i]!;
    if (current === target) {
      const values: number[] = [];
      for (let n: number | null = current; n !== null; n = predecessor.get(n)!) values.push(n);
      return {
        status: "found",
        values: values.reverse()
      };
    }
    for (const step of steps) {
      if (step > maximum - current) break;
      const next = current + step;
      if (predecessor.has(next)) continue;
      if (queue.length === stateLimit) {
        truncated = true;
        continue;
      }
      predecessor.set(next, current);
      queue.push(next);
    }
  }
  return truncated ? {
    status: "unknown",
    reason: "state_limit"
  } : {
    status: "unreachable"
  };
}
