// SPDX-License-Identifier: Apache-2.0
import { createHash } from "node:crypto";
import { canonicalJson, type ModelState } from "@permitzip/bim-kernel";
import {
  checks, defineScript, runScript, sliceModel,
  type ModelSlice, type MoveCheckSpec, type ScriptReport,
} from "@permitzip/bim-script";

export interface RequiredScriptCheck {
  readonly projectId: string;
  readonly modelId: string;
  readonly move: MoveCheckSpec;
  /** True only for an authoritative empty link inventory on this exact native model. */
  readonly nativeOnly: (model: ModelState) => boolean;
}

export function inventoryReady(rule: RequiredScriptCheck, model: ModelState): boolean {
  return model.modelId === rule.modelId && rule.nativeOnly(model) === true;
}

export function checkKey(rule: RequiredScriptCheck, head: ModelState): string {
  const input = { project: rule.projectId, model: rule.modelId, move: rule.move, head };
  return createHash("sha256").update(canonicalJson(input)).digest("hex");
}

/** Replay only host code on the kernel's proposed state. Never run submitted source here. */
export async function verifyRequiredCheck(rule: RequiredScriptCheck, head: ModelState,
  after: ModelState, slice: ModelSlice, reports: readonly ScriptReport[] = []) {
  if (!slice.complete || !slice.moveLinkInventoryComplete || slice.linkedSources?.length ||
      !inventoryReady(rule, head) || !inventoryReady(rule, after)) {
    return { refused: "A complete native model and confirmed empty link inventory are required." };
  }
  const key = checkKey(rule, head);
  let refusal = "Host verification did not complete.";
  const replay = defineScript({
    kind: "layout", reads: { all: true },
    async run(ctx) {
      const report = await checks.moveReport(ctx, rule.move);
      const { move, clashes } = report;
      ctx.report("Travel and clashes", report);
      if (move.state !== "clear" || move.unresolvedCount || move.contactCount) {
        refusal = "Required travel is " + move.state + ". Inspect contacts and unresolved obstacles.";
      } else if (clashes.warning || clashes.not_checked?.length || clashes.turned_off?.length) {
        refusal = "Required clash coverage is incomplete.";
      } else if (clashes.by_severity.error) {
        refusal = "Resolve " + clashes.by_severity.error + " clash error(s) before applying.";
      } else {
        refusal = "";
      }
    },
  });
  const result = await runScript(replay, {
    slice: sliceModel(after, { all: true }, [], slice.features, {}, { moveLinkInventoryComplete: true }),
    scriptHash: "sha256:" + key, values: {},
  });
  if (refusal) return { refused: refusal };
  if (reports.length !== 1 || canonicalJson(reports) !== canonicalJson(result.report ?? [])) {
    return { refused: "Supply exactly the current Travel and clashes report for the proposed model." };
  }
  return { key };
}
