import { asRevision, commandSchema, executeCommand, withUpgradePolicy, type ModelState } from "@permitzip/bim-kernel";
import { PackSet, runPackLint, withPackSet } from "@permitzip/bim-pack";
import { SECURITY_PACK } from "@permitzip/bim-pack-security";
import { specimen } from "./studio";
export const enabled = PackSet.create([SECURITY_PACK]);
export const obs = {
  motorRunning: false,
  releaseConfirmed: false,
  freeEgress: true,
  faulted: false,
  activeClaims: 0,
  authorized: false
};
export const safe = {
  initial: 0,
  closed: true,
  modes: [{
    ...obs,
    next: [0]
  }]
};
export const invalid = {
  initial: 0,
  closed: true,
  modes: [{
    ...obs,
    motorRunning: true,
    freeEgress: false,
    activeClaims: 2,
    next: [0]
  }]
};
export const electrical = {
  one_way_m: 125,
  resistance_ohm_per_km: 8,
  current_a: 2.5,
  source_v: 20,
  maximum_drop_pct: 10
};
const observer = {
  id: "mathematical-observer",
  positionM: [0, 0, 0],
  direction: [1, 0, 0],
  rangeM: 5,
  halfAngleDeg: 80
};
export const scene = {
  observers: [observer],
  samplesM: [[1, 0, 0]],
  obstructionsM: [],
  requiredFraction: 1
};
export const zone = {
  type: "security.zone",
  id: "Z",
  name: "Fictional zone"
};
export const openingRecord = {
  type: "security.opening",
  id: "O",
  name: "Fictional opening",
  zoneId: "Z"
};
export const supply = {
  type: "security.supply",
  id: "S",
  name: "Fictional supply"
};
export function save(entries: unknown[], model: ModelState = specimen()) {
  return withPackSet(enabled, () => withUpgradePolicy(() => true, () => {
    const command = commandSchema.parse({
      type: "batch_edits",
      commands: entries.map(entry => ({
        type: "save_catalog_entry",
        entry
      }))
    });
    const result = executeCommand(model, command);
    if (!result.ok) throw new Error(result.error.message);
    return result.model;
  }));
}
export function flags(model: ModelState) {
  return runPackLint(model, enabled).filter(f => f.rule.startsWith("security.")).map(f => f.rule).sort();
}
export const sameRevision = (model: ModelState) => ({
  ...model,
  revision: asRevision(0)
});
