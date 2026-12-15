// SPDX-License-Identifier: Apache-2.0
/** One synthetic hysteresis cycle (not contact geometry).
 * The driver is affine between waypoints. Each guard is a fixed but unknown
 * member of its declared closed band. Every decision is an exact comparison
 * of declared binary64 endpoints; there is no computed geometric bound.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";

type Band = readonly [number, number];
export type HeldMode = "free" | "latched" | "released";
export type HeldModeStatus = "met" | "short" | "not_proven";
export interface HeldModeInput {
  readonly trip: Band;
  readonly reset: Band;
  readonly stops: Band;
  readonly start: number;
  readonly steps: readonly { readonly to: number; readonly expect: HeldMode }[];
}
interface Observation {
  step: number; from: number; to: number; prior: HeldMode; end: HeldMode;
  expect: HeldMode; crossing: Band | null;
}
interface Failure {
  step: number; at: number; reason: "travel-stop" | "unexpected-end-mode";
  observed: HeldMode | null;
}
type Claims = {
  status: HeldModeStatus;
  reason: string | null;
  observations: readonly Observation[];
  failure: Failure | null;
};
type HeldModeBody = {
  schema: "mutiny.spatial/2";
  kind: "held-mode";
  travel: { input: HeldModeInput; requested: Band; verified: Band | null };
  obstacles: Claims;
};
const sha = (x: unknown) => `sha256:${sha256HexOf(canonicalJson(x))}`;
export function sealHeldMode(w: HeldModeBody) {
  const { schema, kind, travel, obstacles } = w;
  const { observations: _proof, ...claim } = obstacles;
  const travelDigest = sha(travel), obstacleDigest = sha(claim);
  const body = { schema, kind, travel, obstacles, travelDigest, obstacleDigest };
  return { ...body, digest: sha({ schema, kind, travelDigest, obstacleDigest }), storedDigest: sha(body) };
}
export type HeldModeWitness = ReturnType<typeof sealHeldMode>;

const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const mode = (x: unknown): x is HeldMode => x === "free" || x === "latched" || x === "released";
const pair = (x: unknown): x is Band =>
  Array.isArray(x) && x.length === 2 && finite(x[0]) && finite(x[1]);

export function proveHeldMode(authored: HeldModeInput): HeldModeWitness {
  if (!authored || !pair(authored.trip) || !pair(authored.reset) || !pair(authored.stops) ||
      !finite(authored.start) || !Array.isArray(authored.steps) || authored.steps.length > 256 ||
      Array.from(authored.steps).some(s => !finite(s?.to) || !mode(s?.expect)))
    throw new TypeError("invalid held-mode input shape");
  const input: HeldModeInput = {
    trip: [...authored.trip], reset: [...authored.reset], stops: [...authored.stops],
    start: authored.start, steps: authored.steps.map(({ to, expect }) => ({ to, expect })),
  };
  const observations: Observation[] = [];
  let accepted = 0;
  const count = input.steps.length;
  const done = (status: HeldModeStatus, reason: string | null, failure: Failure | null = null) =>
    sealHeldMode({ schema: "mutiny.spatial/2", kind: "held-mode",
      travel: { input, requested: [0, count], verified: accepted ? [0, accepted] : null },
      obstacles: { status, reason, observations, failure } });
  if (input.trip[0] > input.trip[1] || input.reset[0] > input.reset[1] || input.stops[0] > input.stops[1] || count < 1 ||
      input.reset[1] >= input.trip[0] || input.reset[0] < input.stops[0] || input.trip[1] > input.stops[1] ||
      input.start < input.stops[0] || input.start >= input.trip[0]) return done("not_proven", "invalid-declaration");
  let prior: HeldMode = "free", from = input.start;
  for (const step of input.steps) {
    const { to, expect } = step, n = accepted + 1;
    if (to < input.stops[0] || to > input.stops[1])
      return done("short", "travel-stop", { step: n, at: to, reason: "travel-stop", observed: null });
    let end: HeldMode = prior;
    let crossing: Band | null = null;
    if (prior === "free") {
      if (to >= input.trip[1]) { end = "latched"; crossing = [...input.trip]; }
      else if (to >= input.trip[0]) return done("not_proven", "trip-guard-ambiguous");
    } else if (prior === "latched") {
      if (to <= input.reset[0]) { end = "released"; crossing = [...input.reset]; }
      else if (to <= input.reset[1]) return done("not_proven", "release-guard-ambiguous");
    } else {
      // The model has no route into another cycle. Do not call later travel safe.
      return done("not_proven", "beyond-single-cycle");
    }
    observations.push({ step: n, from, to, prior, end, expect, crossing });
    if (end !== expect)
      return done("short", "unexpected-end-mode", { step: n, at: to, reason: "unexpected-end-mode", observed: end });
    accepted = n; prior = end; from = to;
  }
  return done("met", null);
}
