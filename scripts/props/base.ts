import { asRevision, commandSchema, DEFAULT_SETTINGS, planCommit, withUpgradePolicy, type Changeset, type ModelState } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";

installFirstPartyAddOns();
export const BASE = "d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6";
export type Raw = { type: string; [key: string]: unknown };
export type Variant = "same" | "edit" | "delete" | "disjoint" | "sill";
export type Step = { cmd: Raw; session?: string; stale?: boolean; require?: boolean } | { merge: Variant; n: number };
export function empty(): ModelState {
  return { modelId: "props", settings: DEFAULT_SETTINGS, revision: asRevision(0), elements: {}, connections: [] };
}
export function decide(head: ModelState, history: Changeset[], raw: Raw, session = "a") {
  const command = commandSchema.parse(raw);
  return withUpgradePolicy(() => true, () => planCommit(head, [], {
    command, actor: { id: "test", name: "Test", kind: "human" }, clientSessionId: session,
    idempotencyKey: "props-" + session + "-" + (head.revision + 1), baseRevision: head.revision,
  }, () => "2026-12-12T00:00:00Z", history));
}
export function must(head: ModelState, raw: Raw) {
  const d = decide(head, [], raw);
  if (!d.ok) throw Error("setup " + raw.type + " " + d.error.message);
  return d.model;
}
export const level = { type: "create_level", levelId: "L", name: "Ground", elevationMm: 0 };
export const wall = { type: "create_element", kind: "wall", levelId: "L", elementId: "w",
  placement: { kind: "line", start: { x: 0, y: 0 }, end: { x: 6000, y: 0 } }, size: { thicknessMm: 150, heightMm: 3000 } };
export const thickness = (mm: number, id = "w") => ({ type: "set_element_thickness", elementIds: [id], thicknessMm: mm });
export const drop = (id: string) => ({ type: "delete_elements", ids: [id], policy: "disconnect" });
export const windowCmd = { type: "create_hosted", elementId: "win", kind: "opening", openingType: "window", hostId: "w",
  s: 3000, side: 1, size: { widthMm: 1200, heightMm: 1200 }, values: { "opening.sill_mm": 900 } };
export function random(seed: number) {
  let x = seed >>> 0;
  return (limit: number) => {
    x = (x + 0x9e3779b9) >>> 0;
    let t = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
    t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
    return Math.floor(((t ^ (t >>> 15)) >>> 0) / 4294967296 * limit);
  };
}
