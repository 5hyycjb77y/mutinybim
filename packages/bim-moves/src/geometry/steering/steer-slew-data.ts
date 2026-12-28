// SPDX-License-Identifier: Apache-2.0
/** Shared serialization boundary for slew receipts, not geometry or verdicts. */
import { canonicalJson, sha384Digest } from "@permitzip/bim-kernel";

const isArray = (v: unknown): v is readonly unknown[] => Array.isArray(v);

export function snapshotSlewData<T>(input: T): T {
  let budget = 100_000;
  const open = new Set<object>();
  const invalid = () => { throw new TypeError("Slew requires finite dense JSON data"); };
  function visit(v: unknown, depth: number): unknown {
    if (--budget < 0 || depth > 16) return invalid();
    if (v === null || typeof v === "boolean") return v;
    if (typeof v === "number") return Number.isFinite(v) ? v : invalid();
    if (typeof v === "string") return v.length <= 4096 ? v : invalid();
    if (typeof v !== "object" || open.has(v)) return invalid();
    const proto: unknown = Object.getPrototypeOf(v);
    const arr = isArray(v);
    if (!arr && !(proto === null || typeof proto === "object" && Object.getPrototypeOf(proto) === null)) return invalid();
    const ds = Object.getOwnPropertyDescriptors(v), keys = Reflect.ownKeys(v);
    if (arr ? v.length > 8192 || keys.length !== v.length + 1 || !Array.from({ length: v.length }, (_, i) => String(i)).every(k => Object.hasOwn(ds, k)) : keys.length > 64) return invalid();
    open.add(v);
    const entries: [string, unknown][] = [];
    for (const k of keys) {
      if (typeof k !== "string" || k.length > 256) return invalid();
      if (arr && k === "length") continue;
      const d = ds[k];
      if (d === undefined || !d.enumerable || !Object.hasOwn(d, "value")) return invalid();
      entries.push([k, visit(d.value, depth + 1)]);
    }
    open.delete(v);
    return arr ? entries.map(([, x]) => x) : Object.fromEntries(entries);
  }
  return visit(input, 0) as T;
}
export const serializeSlew = (value: unknown) => canonicalJson(value);
export const sealSlewValue = (value: unknown) => sha384Digest(new TextEncoder().encode(serializeSlew(value)));
export const slewKeys = (v: unknown, names: readonly string[]): boolean =>
  v !== null && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === names.length && names.every(k => Object.hasOwn(v, k));
