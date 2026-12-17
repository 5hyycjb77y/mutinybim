// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, sub, type I } from "./interval";

export type Holder = Readonly<{ id: string; engages: I; releases: I; capacityN: I }>;
export interface LoadHandoverInput {
  readonly domain: I;
  readonly loadN: I;
  // Redundant holders are not added: force sharing requires its own physical proof.
  readonly holders: readonly Holder[];
}
export type Status = "met" | "short" | "not_proven";
type Cell = { range: I; guaranteed: string[]; possible: string[]; supportN: I; status: Status };
type Transfer = { from: string; to: string; overlap: I; status: Status };
const limit = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= 1e8;
const band = (x: I) => Array.isArray(x) && x.length === 2 && limit(x[0]) && limit(x[1]) && x[0] <= x[1];
function valid(q: LoadHandoverInput) {
  return band(q.domain) && q.domain[0] < q.domain[1] && band(q.loadN) && q.loadN[0] > 0
    && Array.isArray(q.holders) && q.holders.length > 0 && q.holders.length <= 16
    && new Set(q.holders.map(h => h.id)).size === q.holders.length
    && q.holders.every(h => /^[a-z][a-z0-9-]{0,30}$/.test(h.id) && band(h.engages)
      && band(h.releases) && band(h.capacityN) && h.capacityN[0] >= 0 && h.engages[1] <= h.releases[0]);
}

function status(lo: number, hi: number, relation: ">=" | ">", min: number): Status {
  return relation === ">" ? lo > min ? "met" : hi <= min ? "short" : "not_proven"
    : lo >= min ? "met" : hi < min ? "short" : "not_proven";
}

/** Distinguish whole-closed-cell guaranteed support from open-cell possible support.
 * A holder that could engage only at an endpoint doesn't rescue an interior gap. */
export function evaluateLoadedHandoverCell(q: LoadHandoverInput, range: I): Cell | null {
  if (!valid(q) || !band(range) || range[0] >= range[1] || range[0] < q.domain[0] || range[1] > q.domain[1]) return null;
  const guaranteed = q.holders.filter(h => h.engages[1] <= range[0] && h.releases[0] >= range[1]);
  const possible = q.holders.filter(h => h.engages[0] < range[1] && h.releases[1] > range[0] && h.engages[0] < h.releases[1]);
  const supportN: I = [Math.max(0, ...guaranteed.map(h => h.capacityN[0])), Math.max(0, ...possible.map(h => h.capacityN[1]))];
  return { range, guaranteed: guaranteed.map(h => h.id), possible: possible.map(h => h.id), supportN,
    status: supportN[0] >= q.loadN[1] ? "met" : supportN[1] < q.loadN[0] ? "short" : "not_proven" };
}

const sha = (x: unknown) => `sha256:${sha256HexOf(canonicalJson(x))}`;
type Semantic = { verdict: Status; stop: string | null; failure: unknown; verified: I | null };
export function sealLoadedHandover<Q, R extends Semantic>(request: Q, result: R) {
  const schema = "mutiny.spatial/2", kind = "loaded-handover";
  const { verdict, stop, failure, verified } = result;
  const travelDigest = sha(request), obstacleDigest = sha({ verdict, stop, failure, verified });
  const body = { schema, kind, request, result, travelDigest, obstacleDigest };
  return { ...body, digest: sha({ schema, kind, travelDigest, obstacleDigest }), storedDigest: sha(body) };
}

export function proveLoadedHandover(authored: LoadHandoverInput) {
  const q = JSON.parse(JSON.stringify(authored)) as LoadHandoverInput;
  const cells: Cell[] = [], transfers: Transfer[] = [];
  let verdict: Status = "not_proven", stop: string | null = "unsupported_input", verified: I | null = null;
  let failure: { kind: "drop"; range: I } | { kind: "no_overlap"; from: string; to: string } | null = null;
  if (valid(q)) {
    const cuts = [...new Set([...q.domain, ...q.holders.flatMap(h => [...h.engages, ...h.releases])])]
      .filter(t => t >= q.domain[0] && t <= q.domain[1]).sort((a, b) => a - b);
    cuts.slice(1).forEach((end, j) => cells.push(evaluateLoadedHandoverCell(q, [cuts[j]!, end])!));
    q.holders.slice(1).forEach((h, i) => {
      const p = q.holders[i]!;
      // Credit only overlap occurring inside the requested domain.
      const off: I = [Math.min(q.domain[1], p.releases[0], h.releases[0]), Math.min(q.domain[1], p.releases[1], h.releases[1])];
      const on: I = [Math.max(q.domain[0], p.engages[0], h.engages[0]), Math.max(q.domain[0], p.engages[1], h.engages[1])];
      // The sign (including exact zero) is decided by endpoint ordering, not rounded differences.
      const grade = status(Number(off[0] > on[1]), Number(off[1] > on[0]), ">", 0);
      transfers.push({ from: p.id, to: h.id, overlap: add(sub(off, on), [-1e-6, 1e-6]), status: grade });
    });
    const first = cells.find(c => c.status !== "met");
    const prefixEnd = first?.range[0] ?? q.domain[1];
    verified = prefixEnd > q.domain[0] ? [q.domain[0], prefixEnd] : null;
    const badCell = cells.find(c => c.status === "short");
    const badTransfer = transfers.find(t => t.status === "short");
    if (badCell) failure = { kind: "drop", range: badCell.range };
    else if (badTransfer) failure = { kind: "no_overlap", from: badTransfer.from, to: badTransfer.to };
    const overlapUnknown = transfers.some(t => t.status === "not_proven");
    verdict = failure ? "short" : first || overlapUnknown ? "not_proven" : "met";
    // A verified prefix here represents support AND required overlap; omit it on unresolved transition ordering.
    if (badTransfer || overlapUnknown) verified = null;
    stop = failure?.kind ?? (first ? "capacity_or_holder_state_uncertain" : overlapUnknown ? "overlap_uncertain" : null);
  }
  return sealLoadedHandover(q, { verdict, stop, verified, failure, cells, transfers });
}

// Ideal M093: all forces in chain coordinates, no summed capacity, no rating.
const met: LoadHandoverInput = { domain: [0, 10], loadN: [95, 100], holders: [
  { id: "pawl", engages: [0, 0], releases: [4, 4], capacityN: [125, 135] },
  { id: "brake-wedge", engages: [3, 3], releases: [7, 7], capacityN: [110, 120] },
  { id: "loaded-lever", engages: [6, 6], releases: [10, 10], capacityN: [110, 125] },
] };
export const LOADED_HANDOVER_PRESETS = {
  met,
  short: { ...met, holders: met.holders.map(h => h.id === "brake-wedge" ? { ...h, engages: [5, 5] as I } : h) },
  unknown: { ...met, holders: met.holders.map(h => h.id === "brake-wedge" ? { ...h, capacityN: [80, 120] as I } : h) },
} satisfies Record<string, LoadHandoverInput>;
