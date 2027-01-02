// SPDX-License-Identifier: Apache-2.0
import { canonicalBytes, sha384Digest, writeModelSettings, type ModelState } from "@permitzip/bim-kernel";
import type { PackReadDef, PackReadScope } from "@permitzip/bim-pack/runtime";
import { z } from "zod";

/** Read-only option/evidence preview. No catalogue service, model edits, or physical design verdict. */
export const SHOWER_CONFIGURATION_READ_ID = "residential.shower_configuration_preview";
const id = z.string().trim().min(1).max(160);
const dim = z.number().finite().positive().max(100_000);
const position = z.number().finite().min(0).max(100_000);
const drainKind = z.enum(["point", "linear"]);
const baseKind = z.enum(["cast", "tiled", "prefabricated"]);
const source = z.strictObject({
  kind: z.enum(["author", "agent", "measurement", "manufacturer_document", "supplier_document", "unknown"]),
  reference: z.string().trim().min(1).max(1000).optional(),
});
const ref = { productId: id.optional(), nativePartId: id.optional() };
const dimensions = z.strictObject({
  length: dim.optional(), width: dim.optional(), height: dim.optional(), diameter: dim.optional(), thickness: dim.optional(),
});
const product = z.strictObject({
  id, kind: z.enum(["base", "drain", "valve", "outlet", "finish"]), label: z.string().trim().min(1).max(240),
  vendor: id.optional(), sku: id.optional(), nativePartTypeId: id.optional(),
  source: source.optional(), dimensionsMm: dimensions.optional(),
  // Supplied product claims, not validated manufacturer facts.
  compatibility: z.strictObject({
    baseKinds: z.array(baseKind).min(1).max(3).optional(),
    drainKinds: z.array(drainKind).min(1).max(2).optional(),
    wetArea: z.boolean().optional(),
    valvePorts: z.number().int().positive().max(20).optional(),
    simultaneousGroups: z.number().int().positive().max(20).optional(),
  }).optional(),
});
const point = z.strictObject({ xMm: position, yMm: position });
const linear = z.strictObject({ axis: z.enum(["x", "y"]), offsetMm: position, startMm: position, endMm: position });
const group = z.strictObject({ id, outletIds: z.array(id).min(1).max(20) });
const outlet = z.strictObject({ id, groupId: id, ...ref });
const mode = z.strictObject({ id, groupIds: z.array(id).min(1).max(20) });
const input = z.strictObject({
  requestedModeId: id,
  expectedRevisionId: id.optional(),
  expectedConfigurationId: id.optional(),
  sourceCoverage: z.enum(["complete", "incomplete", "not_checked"]),
  base: z.strictObject({ kind: baseKind, lengthMm: dim, widthMm: dim, wetAssembly: z.boolean(), ...ref }),
  // A saved UI draft can have an obsolete inactive branch. Only parse the selected branch.
  drain: z.strictObject({ id, kind: drainKind, point: z.unknown().optional(), linear: z.unknown().optional(), ...ref }),
  valve: z.strictObject({
    id, ...ref,
    routing: z.strictObject({
      source,
      allowedGroupSets: z.array(z.array(id).min(1).max(20)).min(1).max(20),
    }).optional(),
  }),
  groups: z.array(group).min(1).max(20),
  outlets: z.array(outlet).min(1).max(50),
  modes: z.array(mode).min(1).max(20),
  finishes: z.array(z.strictObject({
    id, surfaceId: id, form: z.enum(["tile", "sheet", "coating", "solid", "other"]), ...ref,
  })).max(50),
  products: z.array(product).max(150),
});
export type ShowerConfigurationInput = z.input<typeof input>;
export type ShowerProduct = z.infer<typeof product>;
type Issue = { readonly status: "unknown" | "refused"; readonly field: string; readonly reason: string };
type ChoiceRef = { readonly productId?: string; readonly nativePartId?: string };
type Drain = ChoiceRef & { readonly id: string } & (
  { readonly kind: "point"; readonly point: z.infer<typeof point> } |
  { readonly kind: "linear"; readonly linear: z.infer<typeof linear> }
);
export interface EffectiveShowerConfiguration {
  readonly base: z.infer<typeof input>["base"];
  readonly drain: Drain;
  readonly valve: z.infer<typeof input>["valve"];
  /** Only groups/outlets selected by the requested mode. A group never partially activates. */
  readonly mode: { readonly id: string; readonly outletIds: readonly string[] };
  readonly groups: readonly z.infer<typeof group>[];
  readonly outlets: readonly z.infer<typeof outlet>[];
  readonly finishes: z.infer<typeof input>["finishes"];
  readonly products: readonly ShowerProduct[];
}
export interface ShowerConfigurationPreview {
  readonly modelId: string;
  readonly revisionId: string;
  readonly revision: number;
  readonly revisionBasis: "saved_snapshot" | "working_snapshot" | "unproven";
  readonly savedRevisionEvidence: boolean;
  readonly unsavedRecordIds: readonly string[];
  readonly configurationId: string | null;
  readonly requestedModeId: string | null;
  readonly status: "ready" | "unknown" | "refused";
  readonly effective: EffectiveShowerConfiguration | null;
  readonly issues: readonly Issue[];
  readonly declaredSourceCoverage: "complete" | "incomplete" | "not_checked";
  /** Completeness of evaluated supplied inputs, not an attestation about external product documents. */
  readonly sourceCoverage: "complete" | "incomplete" | "not_checked";
  /** These are supplied assertions only; no external source was inspected. */
  readonly externalSourcesVerified: false;
  readonly engineeringApproval: false;
  readonly commands: readonly [];
}
const digest = (value: object) => sha384Digest(canonicalBytes(value));
/** Include current records, links and settings, not just a numeric revision (working edits can share one). */
export function showerRevisionId(model: ModelState): string {
  return digest({ modelId: model.modelId, revision: model.revision, elements: model.elements, connections: model.connections, settings: writeModelSettings(model.settings) });
}
const ordered = <T extends {id: string}>(values: readonly T[]) => [...values].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const setKey = (ids: readonly string[]) => JSON.stringify([...ids].sort());
const repeated = (ids: readonly string[]) => new Set(ids).size !== ids.length;
const documented = (s: z.infer<typeof source> | undefined) => !!s?.reference && (s.kind === "manufacturer_document" || s.kind === "supplier_document");

export function previewShowerConfiguration(model: ModelState, raw: unknown, scope?: PackReadScope): ShowerConfigurationPreview {
  const complete = scope?.complete === true;
  const revisionBasis = !complete ? "unproven" as const : scope.unsaved ? "working_snapshot" as const : "saved_snapshot" as const;
  const revisionId = complete ? showerRevisionId(model) : "unproven";
  // Even an empty list is not saved-revision evidence: a working read may have deleted records.
  const unsavedRecordIds = complete && scope.unsaved ? Object.keys(model.elements).filter(id => scope.unsaved?.(id)).sort() : [];
  const issues: Issue[] = [];
  const note = (status: Issue["status"], field: string, reason: string) => issues.push({ status, field, reason });
  const refused = (field: string, reason: string) => note("refused", field, reason);
  const unknown = (field: string, reason: string) => note("unknown", field, reason);
  const result = (requestedModeId: string | null, declaredSourceCoverage: ShowerConfigurationPreview["sourceCoverage"], effective: EffectiveShowerConfiguration | null): ShowerConfigurationPreview => {
    const status = issues.some(i => i.status === "refused") ? "refused" : issues.length ? "unknown" : "ready";
    // A declaration of completeness cannot overrule an actual missing/invalid input.
    const sourceCoverage = declaredSourceCoverage === "not_checked" ? "not_checked" : status !== "ready" ? "incomplete" : declaredSourceCoverage;
    return { modelId: model.modelId, revisionId, revision: model.revision, revisionBasis,
      savedRevisionEvidence: revisionBasis === "saved_snapshot", unsavedRecordIds,
      configurationId: status === "refused" || !effective ? null : digest({declaredSourceCoverage, sourceCoverage, effective}),
      requestedModeId, status, declaredSourceCoverage, sourceCoverage, effective: status === "refused" ? null : effective,
      issues, commands: [], externalSourcesVerified: false, engineeringApproval: false };
  };
  if (!complete) { refused("model", "Complete model read required."); return result(null, "not_checked", null); }
  const parsed = input.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) refused(issue.path.join(".") || "input", issue.message);
    return result(null, "not_checked", null);
  }
  const p = parsed.data;
  const done = (effective: EffectiveShowerConfiguration | null = null) => result(p.requestedModeId, p.sourceCoverage, effective);
  if (p.expectedRevisionId !== undefined && p.expectedRevisionId !== revisionId) {
    refused("expectedRevisionId", "Preview is stale; re-read against the current model revision and records.");
    return done();
  }
  if (p.sourceCoverage !== "complete") unknown("sourceCoverage", "Author has not declared source evidence coverage complete.");
  for (const [key, rows] of Object.entries({ products: p.products, groups: p.groups, outlets: p.outlets, modes: p.modes, finishes: p.finishes })) {
    if (repeated(rows.map(r => r.id))) refused(key, "Duplicate IDs are ambiguous.");
  }
  if (repeated(p.finishes.map(f => f.surfaceId))) refused("finishes", "One effective finish per surface is required.");
  const groups = new Map(p.groups.map(g => [g.id, g]));
  const outlets = new Map(p.outlets.map(o => [o.id, o]));
  for (const g of p.groups) {
    if (repeated(g.outletIds)) refused("groups." + g.id, "Duplicate outlet in group.");
    for (const o of g.outletIds) if (outlets.get(o)?.groupId !== g.id) refused("groups." + g.id, "Outlet membership must match its declared group.");
  }
  for (const o of p.outlets) if (!groups.get(o.groupId)?.outletIds.includes(o.id)) refused("outlets." + o.id, "Outlet has no matching group membership.");
  for (const m of p.modes) if (repeated(m.groupIds) || m.groupIds.some(g => !groups.has(g))) refused("modes." + m.id, "Mode must name distinct existing whole groups.");
  const selectedMode = p.modes.find(m => m.id === p.requestedModeId);
  if (!selectedMode) refused("requestedModeId", "Requested mode is not defined.");
  if (issues.some(i => i.status === "refused") || !selectedMode) return done();
  const activeGroups = ordered(p.groups.filter(g => selectedMode.groupIds.includes(g.id))).map(g => ({ ...g, outletIds: [...g.outletIds].sort() }));
  const activeOutlets = ordered(p.outlets.filter(o => selectedMode.groupIds.includes(o.groupId)));
  const nativeOutletIds = activeOutlets.flatMap(o => o.nativePartId ? [o.nativePartId] : []);
  if (repeated(nativeOutletIds)) { refused("outlets.nativePartId", "Active outlet bindings cannot share a native record."); return done(); }
  const { id: drainId, kind, productId, nativePartId } = p.drain;
  const drainRef = { id: drainId, ...(productId === undefined ? {} : {productId}), ...(nativePartId === undefined ? {} : {nativePartId}) };
  let drain: Drain;
  if (kind === "point") {
    const q = point.safeParse(p.drain.point);
    if (!q.success) { refused("drain.point", "Active point drain needs finite xMm and yMm."); return done(); }
    if (q.data.xMm <= 0 || q.data.yMm <= 0 || q.data.xMm >= p.base.lengthMm || q.data.yMm >= p.base.widthMm) {
      refused("drain.point", "Point location must lie in the interior of the declared base."); return done();
    }
    drain = { ...drainRef, kind, point: q.data };
  } else {
    const q = linear.safeParse(p.drain.linear);
    if (!q.success) { refused("drain.linear", "Active linear drain needs axis, offset, start and end in mm."); return done(); }
    const along = q.data.axis === "x" ? p.base.lengthMm : p.base.widthMm;
    const across = q.data.axis === "x" ? p.base.widthMm : p.base.lengthMm;
    if (q.data.startMm >= q.data.endMm || q.data.endMm > along || q.data.offsetMm > across) {
      refused("drain.linear", "Line must be nonempty and lie within the declared base."); return done();
    }
    drain = { ...drainRef, kind, linear: q.data };
  }
  const products = new Map(p.products.map(x => [x.id, x]));
  const retained = new Map<string, ShowerProduct>();
  const select = (choice: ChoiceRef, expected: ShowerProduct["kind"], field: string, dims: (keyof z.infer<typeof dimensions>)[]) => {
    if (choice.nativePartId) {
      const record = model.elements[choice.nativePartId];
      const allowed = expected === "base" ? ["part", "slab"] : expected === "finish" ? ["part", "wall", "slab", "ceiling"] : ["part"];
      if (!record) unknown(field + ".nativePartId", "Referenced native record is absent from this model snapshot.");
      else if (!allowed.includes(record.kind)) refused(field + ".nativePartId", "Native record kind does not match the selected role.");
    }
    if (!choice.productId) { unknown(field + ".productId", "No product selected; geometry is design intent only."); return; }
    const selected = products.get(choice.productId);
    if (!selected) { unknown(field + ".productId", "Selected product record is not supplied."); return; }
    if (selected.kind !== expected) { refused(field + ".productId", "Product kind does not match its selected role."); return; }
    retained.set(selected.id, selected);
    if (!selected.source?.reference || selected.source.kind === "unknown") unknown(field + ".source", "Product source reference is absent.");
    for (const d of dims) if (selected.dimensionsMm?.[d] === undefined) unknown(field + ".dimensionsMm." + d, "Required product dimension is absent.");
    if (selected.nativePartTypeId) {
      const record = model.elements[selected.nativePartTypeId];
      if (!record) unknown(field + ".nativePartTypeId", "Native type record not found in this snapshot; not verified.");
      else if (record.kind !== "part_type") refused(field + ".nativePartTypeId", "Native reference does not name a part type.");
    }
    return selected;
  };
  const base = select(p.base, "base", "base", ["length", "width"]);
  const d = select(drain, "drain", "drain", kind === "point" ? ["diameter"] : ["length", "width"]);
  const v = select(p.valve, "valve", "valve", ["width", "height"]);
  for (const o of activeOutlets) select(o, "outlet", "outlets." + o.id, ["width", "height"]);
  for (const f of p.finishes) select(f, "finish", "finishes." + f.id, f.form === "coating" ? [] : ["width", "length"]);
  const verifyCompatibility = (selected: ShowerProduct | undefined, field: string, accepted: boolean | undefined) => {
    if (!selected || !documented(selected.source) || accepted === undefined) unknown(field, "Compatibility not established by a supplied product document reference.");
    else if (!accepted) refused(field, "Declared product compatibility excludes this choice.");
  };
  verifyCompatibility(base, "base.kind", base?.compatibility?.baseKinds?.includes(p.base.kind));
  verifyCompatibility(base, "base.drainKind", base?.compatibility?.drainKinds?.includes(kind));
  verifyCompatibility(d, "drain.kind", d?.compatibility?.drainKinds?.includes(kind));
  if (p.base.wetAssembly) {
    verifyCompatibility(base, "base.wetAssembly", base?.compatibility?.wetArea);
    verifyCompatibility(d, "drain.wetAssembly", d?.compatibility?.wetArea);
    for (const f of p.finishes) {
      const fProduct = f.productId ? retained.get(f.productId) : undefined;
      verifyCompatibility(fProduct, "finishes." + f.id + ".wetAssembly", fProduct?.compatibility?.wetArea);
    }
  } else unknown("base.wetAssembly", "Wet-area assembly was not selected; not evidence of shower suitability.");
  if (p.base.kind !== "tiled" && base?.dimensionsMm?.length !== undefined && base.dimensionsMm.width !== undefined &&
      (base.dimensionsMm.length !== p.base.lengthMm || base.dimensionsMm.width !== p.base.widthMm)) {
    refused("base.dimensionsMm", "Fixed base product dimensions differ from the declared base.");
  }
  if (drain.kind === "linear" && d?.dimensionsMm?.length !== undefined && d.dimensionsMm.length !== drain.linear.endMm - drain.linear.startMm) {
    refused("drain.dimensionsMm.length", "Linear drain length differs from the declared product length.");
  }
  if (v?.compatibility?.valvePorts !== undefined && p.groups.length > v.compatibility.valvePorts) {
    verifyCompatibility(v, "valve.ports", false);
  } else verifyCompatibility(v, "valve.ports", v?.compatibility?.valvePorts === undefined ? undefined : true);
  verifyCompatibility(v, "valve.simultaneousGroups", v?.compatibility?.simultaneousGroups === undefined ? undefined : activeGroups.length <= v.compatibility.simultaneousGroups);
  const routing = p.valve.routing;
  if (!routing || !documented(routing.source)) unknown("valve.routing", "Exact group routing requires a supplied compatibility document reference.");
  else {
    for (const g of routing.allowedGroupSets) if (repeated(g) || g.some(id => !groups.has(id))) refused("valve.routing", "Routing names duplicate or nonexistent groups.");
    if (!routing.allowedGroupSets.some(g => setKey(g) === setKey(selectedMode.groupIds))) refused("valve.routing", "Selected group combination is not in the declared routing.");
  }
  const effective: EffectiveShowerConfiguration = {
    base: p.base, drain,
    valve: { ...p.valve, ...(routing ? {routing: {...routing, allowedGroupSets: routing.allowedGroupSets.map(g => [...g].sort()).sort((a,b) => setKey(a) < setKey(b) ? -1 : setKey(a) > setKey(b) ? 1 : 0)}} : {}) },
    groups: activeGroups, outlets: activeOutlets,
    mode: { id: selectedMode.id, outletIds: activeOutlets.map(o => o.id) },
    finishes: ordered(p.finishes), products: ordered([...retained.values()]).map(x => ({
      ...x, ...(x.compatibility ? {compatibility: {...x.compatibility,
        ...(x.compatibility.baseKinds ? {baseKinds:[...x.compatibility.baseKinds].sort()} : {}),
        ...(x.compatibility.drainKinds ? {drainKinds:[...x.compatibility.drainKinds].sort()} : {}),
      }} : {}),
    })),
  };
  const preview = done(effective);
  if (p.expectedConfigurationId !== undefined && p.expectedConfigurationId !== preview.configurationId) {
    refused("expectedConfigurationId", "Effective configuration changed; preview again."); return done();
  }
  return preview;
}

export const SHOWER_CONFIGURATION_READ: PackReadDef = {
  id: SHOWER_CONFIGURATION_READ_ID,
  label: "Shower design option and declared product evidence preview (read only)",
  run(model, raw, scope) {
    return previewShowerConfiguration(model, raw, scope);
  },
};
