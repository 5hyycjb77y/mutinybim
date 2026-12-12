import { asElementId, commandSchema, forkState, resolveThreeWayMerge, threeWayMerge, type ElementId,
  type MergeApprovalRecord, type ModelState, type Responsibility } from "@permitzip/bim-kernel";
import { createDemoModel } from "@permitzip/bim-pack-mechanical/seed";
import { InMemoryBranchHost, type MergeApprovalSource } from "@permitzip/bim-sync";
import { attach, settle } from "../../packages/bim-sync/__tests__/support/b8-branch-host";
import { drop, empty, level, must, thickness, wall, windowCmd, type Raw, type Variant } from "./base";

const at = (m: ModelState) => (id: ElementId) => m.elements[id] ?? null;
function fields(sill: boolean, n: number) {
  const start = must(must(empty(), level), wall);
  const base = sill ? must(start, windowCmd) : start;
  const id = asElementId(sill ? "win" : "w");
  const value = (key: string, v: number | boolean) => ({ type: "set_element_values", elementIds: [id], values: { [key]: v } });
  const key = "opening.sill_mm";
  const main = must(base, sill ? value(key, 1000) : value("join.disallow_start", true));
  const branch = must(forkState(base, base.revision, []), sill ? value(key, 1500 + n) : value("join.disallow_end", true));
  const args = [at(base), at(main), at(branch), [id], [id]] as const;
  const initial = threeWayMerge(...args);
  if (sill && !initial.conflicts.some(c => c.fields?.some(f => f.path === "values." + key))) throw Error("missing-conflict");
  const out = sill ? resolveThreeWayMerge(...args, [{ elementId: id, field: "values." + key, choose: "theirs" }]) : initial;
  const record = out.writes[0]?.record;
  const values: Record<string,unknown> | undefined = record && "values" in record ? record.values : undefined;
  if (out.conflicts.length || !values || (sill ? values[key] !== 1500 + n : !values["join.disallow_start"] || !values["join.disallow_end"])) {
    throw Error((sill ? "sill-choice " : "independent-keys ") + JSON.stringify({ values, conflicts: out.conflicts }));
  }
}

// Use the sync test transport, including actual proposal digest and sequencer.
// All ids supplied by the host are local to this run and stay out of the trace.
export async function checkMerge(variant: Variant, n: number, plant = false) {
  if (variant === "disjoint" || variant === "sill") return fields(variant === "sill", n);
  const actor = { id: "test", name: "Test", kind: "human" as const };
  const responsibility = (discipline: string, digit: string): Responsibility => ({
    id: digit.repeat(8) + "-1111-4111-8111-111111111111", discipline,
    party: { kind: "person", ref: "review-" + digit, label: "Reviewer " + digit }, acceptedAt: "2026-11-01T00:00:00Z",
  });
  const arch = responsibility("architecture", "1");
  const proposalId = "33333333-3333-4333-8333-333333333333";
  const approvals: MergeApprovalRecord[] = [];
  let branchId = "";
  const snapshot = () => ({ responsibilities: [arch, responsibility("mechanical", "2")], leads: [], rules: {}, approvals: [...approvals] });
  const source: MergeApprovalSource = {
    responsibilitiesFor: async () => snapshot(),
    proposalFor: async () => ({ ...snapshot(), proposal: { id: proposalId, baseModelId: "props", branchId, status: "open", proposedBy: actor.id } }),
  };
  const seed = must(createDemoModel("props"), level);
  const host = await InMemoryBranchHost.start(variant === "delete" ? seed : must(seed, wall), {}, source);
  const ref = await host.registry.create({ baseModelId: "props", baseRevision: (await host.main.store.head()).revision, name: "Option", createdBy: actor.id });
  branchId = ref.branchId;
  const served = await host.open(ref.modelId);
  if (!served) throw Error("setup branch");
  const tab = attach(served.hub, actor, "props-edit", { modelId: ref.modelId });
  const edit = async (cmd: Raw) => {
    const count = tab.outcomes.length;
    const res = tab.client.submit(commandSchema.parse(cmd));
    if (!res.ok) throw Error("setup " + cmd.type + " " + res.error.message);
    await settle();
    if (tab.outcomes[count]?.status !== "committed") throw Error("setup outcome " + JSON.stringify(tab.outcomes[count]));
  };
  const preview = async () => {
    const res = await tab.client.mergeRequest({ type: "merge_preview" });
    if (res.type !== "merge_preview_result") throw Error("setup preview " + res.type);
    return res.preview;
  };
  try {
    await settle();
    await edit(variant === "delete" ? wall : thickness(200));
    await edit({ type: "set_terminal_cfm", terminalId: "sd-1", cfm: 420 + n });
    const first = await preview();
    const part = first.parts.find(p => p.discipline === "architecture");
    if (!part?.elementIds.includes(asElementId("w"))) throw Error("setup no wall");
    approvals.push({ responsibilityId: arch.id, approverRef: arch.party.ref, approverLabel: arch.party.label,
      deltaDigest: part.deltaDigest, decision: "approved", seenBranchHead: first.branchHead, decidedAt: "2026-12-01T00:00:00Z" });
    const r = await tab.client.mergeRequest({ type: "merge_apply", proposalId });
    if (r.type !== "merge_apply_result" || r.allLanded || r.landed.length !== 1 || r.landed[0]?.discipline !== "architecture"
      || !r.waiting.some(p => p.discipline === "mechanical") || host.registry.stateOf(ref.modelId) !== "open") throw Error("setup partial " + JSON.stringify(r));
    const main = await host.main.store.head();
    if (main.elements.w?.kind !== "wall") throw Error("setup landing");
    if (variant === "same") {
      const d = await host.main.sequencer.submit({ actor, baseRevision: main.revision, idempotencyKey: "props-main", command: commandSchema.parse(thickness(250 + n)) });
      if (d.status !== "committed") throw Error("setup concurrent");
    }
    await edit(variant === "delete" ? drop("w") : thickness(250 + n));
    const next = await preview();
    const conflict = plant || next.conflicts.some(c => c.elementId === "w");
    const writes = next.parts.some(p => p.elementIds.includes(asElementId("w")));
    if (variant === "delete" ? !writes && !conflict : conflict || writes !== (variant === "edit")) {
      throw Error("partial-" + variant + " " + JSON.stringify({ conflict, writes, already: next.alreadyOnMain }));
    }
  } finally {
    tab.client.dispose();
  }
}
