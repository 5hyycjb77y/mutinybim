// SPDX-License-Identifier: Apache-2.0
/**
 * Zero-import fixture-to-graph binder. This is not a second geometry checker:
 * the receiving entry point must also replay the pinned native graph reader.
 * Hold bands are declared independently measured inputs, not motor sizing.
 */
export interface ToolExchangeInput {
  acquire: readonly [number, number];
  release: readonly [number, number];
  loadN: number;
  retainedN: readonly [number, number];
  receivingN: readonly [number, number];
}
const quant = (n: unknown): n is number =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= 0 && n <= 10000;
const band = (x: unknown, lo: number, hi: number): x is readonly [number, number] =>
  Array.isArray(x) && x.length === 2 && quant(x[0]) && quant(x[1]) && lo <= x[0] && x[0] <= x[1] && x[1] <= hi;
const names = ["acquire", "release", "loadN", "retainedN", "receivingN"];
const exactKeys = (x: unknown, keys: string[]) => typeof x === "object" && x !== null &&
  !Array.isArray(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x, k));
export function checkToolExchangeInput(x: unknown): x is ToolExchangeInput {
  if (!exactKeys(x, names)) return false;
  const f = x as ToolExchangeInput;
  return band(f.acquire, 4, 8) && band(f.release, 4, 8) &&
    band(f.retainedN, 0, 10000) && band(f.receivingN, 0, 10000) && quant(f.loadN) && f.loadN > 0;
}
export function sameToolExchangeData(x: unknown, y: unknown, depth = 0): boolean {
  if (x === y) return true;
  if (depth > 80 || typeof x !== "object" || typeof y !== "object" || x === null || y === null ||
      Array.isArray(x) !== Array.isArray(y)) return false;
  const a = x as Record<string, unknown>, b = y as Record<string, unknown>, k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every(s => Object.hasOwn(b, s) && sameToolExchangeData(a[s], b[s], depth + 1));
}
export function toolExchangeDeclaration(f: ToolExchangeInput) {
  if (!checkToolExchangeInput(f)) throw new Error("Expected integer tick bands wholly within the dock dwell and positive declared load");
  const swing = { op: "cam", driver: 0, knots: [[0, 0, 0], [1, 0, 0], [3, 90, 0], [9, 90, 0], [11, 0, 0], [12, 0, 0]] } as const;
  const plunge = { op: "cam", driver: 0, knots: [[0, 0, 0], [3, 0, 0], [4, .125, 0], [8, .125, 0], [9, 0, 0], [12, 0, 0]] } as const;
  return {
    motion: { kind: "box" },
    graph: {
      drivers: [{ id: "cam program ticks", range: [0, 12] }],
      joints: [
        { id: "swing shaft", parent: -1, kind: "R", axis: 2, at: [0, 0, 0], q: [swing] },
        { id: "plunge axis", parent: 0, kind: "P", axis: 2, at: [.5, 0, 0], q: [plunge] },
      ],
      seed: [], constraints: [], bodies: [], pairs: [], excludeAdjacent: false,
      lash: [f.acquire, f.release, f.retainedN, f.receivingN],
      rows: [
        { id: "swing max", value: swing, relation: "<=", limit: 90.000001 },
        { id: "swing min", value: swing, relation: ">=", limit: -.000001 },
        { id: "plunge max", value: { op: "point", frame: 1, point: [0, 0, 0], axis: 2 }, relation: "<=", limit: .125001 },
        { id: "plunge min", value: plunge, relation: ">=", limit: -.000001 },
        { id: "dock swing", value: { ...swing, at: 6 }, relation: ">=", limit: 89.999999 },
        { id: "dock plunge", value: { ...plunge, at: 6 }, relation: ">=", limit: .124999 },
      ],
      hooks: { inflate: [], require: [
        { id: "positive grip overlap", value: { op: "-", a: { lash: 1 }, b: { lash: 0 } }, relation: ">", limit: 0 },
        { id: "outgoing gripper can hold alone", value: { lash: 2 }, relation: ">=", limit: f.loadN },
        { id: "incoming gripper can hold alone", value: { lash: 3 }, relation: ">=", limit: f.loadN },
      ] },
      maxDepth: 7, maxLeaves: 128,
    },
  } as const;
}
export function bindsToolExchangeWitness(value: unknown): boolean {
  if (!exactKeys(value, ["kind", "input", "native"])) return false;
  const r = value as {kind: unknown; input: unknown; native: {request?: unknown} | null};
  return r.kind === "tool-exchange" && checkToolExchangeInput(r.input) && !!r.native &&
    sameToolExchangeData(r.native.request, toolExchangeDeclaration(r.input));
}
