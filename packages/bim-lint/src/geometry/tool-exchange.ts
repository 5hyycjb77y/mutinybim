// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphRequest, type GraphWitness } from "./joint-graph-witness";
import { bindsToolExchangeWitness, toolExchangeDeclaration, type ToolExchangeInput } from "./tool-exchange-witness";

export interface ToolExchangeWitness {
  kind: "tool-exchange";
  input: ToolExchangeInput;
  native: GraphWitness;
}
export const TOOL_EXCHANGE_PRESETS = {
  met: { acquire: [4, 5], release: [7, 8], loadN: 30, retainedN: [50, 70], receivingN: [45, 65] },
  short: { acquire: [7, 8], release: [4, 5], loadN: 30, retainedN: [50, 70], receivingN: [45, 65] },
  unknown: { acquire: [5, 7], release: [6, 8], loadN: 30, retainedN: [50, 70], receivingN: [45, 65] },
} as const satisfies Record<string, ToolExchangeInput>;
export function proveToolExchange(input: ToolExchangeInput): ToolExchangeWitness {
  const snap = JSON.parse(JSON.stringify(input)) as ToolExchangeInput;
  const native = solveGraph(toolExchangeDeclaration(snap) as GraphRequest);
  return {kind: "tool-exchange", input: snap, native};
}
export function readToolExchange(value: unknown) {
  if (!bindsToolExchangeWitness(value)) return {status: "rejected" as const, reason: "tool-exchange fixture/graph mismatch"};
  const r = value as ToolExchangeWitness;
  return readGraph(r.native, toolExchangeDeclaration(r.input) as GraphRequest);
}
