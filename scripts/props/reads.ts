// SPDX-License-Identifier: Apache-2.0
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { validateModel, type ModelState } from "@permitzip/bim-kernel";
import { evaluateOpenEnds, sliceAsModel, sliceModel, sliceReader } from "@permitzip/bim-script";
import type { AgentSession, ElementRow, ModelSummary, NetworkInspection, validationIssues } from "@permitzip/bim-sync";
import { z } from "zod";
import type { ReadToolHost, ToolResult } from "../../packages/bim-mcp/src/host";
import { registerBimNetworkReadTools, registerBimSummaryReadTools } from "../../packages/bim-mcp/src/reads/tools";
import { LOCAL_SCHEMAS } from "../../packages/bim-mcp/src/schemas";

// Capture the same four handlers registered by the core pack. No transport,
// shared mutable model or cached answer. Each invocation supplies its own head.
type Handler = (args: unknown, model: ModelState) => Promise<ToolResult>;
const handlers = new Map<string, Handler>();
const sink = {
  registerTool(name: string, spec: { inputSchema: z.ZodRawShape }, handler: Handler) {
    const schema = z.object(spec.inputSchema);
    handlers.set(name, (args, model) => handler(schema.parse(args), model));
  },
} as unknown as McpServer;
const host: ReadToolHost = {
  withArea: async (extra, args, work) => {
    const head = extra as ModelState;
    if (head.modelId !== args.model_id) throw Error("read-target " + args.model_id);
    return work({ model: () => head, branchesAvailable: () => false } as unknown as AgentSession, undefined);
  },
};
registerBimSummaryReadTools(sink, host, { schemas: LOCAL_SCHEMAS });
registerBimNetworkReadTools(sink, host, { schemas: LOCAL_SCHEMAS });

function same(code: string, expected: unknown, actual: unknown, id?: string) {
  if (JSON.stringify(expected) !== JSON.stringify(actual)) {
    throw Error(code + " " + JSON.stringify({ id, expected, actual }).slice(0, 1200));
  }
}

export async function checkReads(model: ModelState, plant = false): Promise<number> {
  const slice = sliceModel(model, { all: true });
  const state = sliceAsModel(slice);
  const kit = sliceReader(slice, () => state);
  const call = async (name: string, args = {}) => {
    const handler = handlers.get(name);
    if (!handler) throw Error("read-unregistered " + name);
    const result = await handler({ model_id: model.modelId, ...args }, model);
    const block = result.content[0];
    if (block?.type !== "text") throw Error("read-format " + name);
    return { error: !!result.isError, text: block.text };
  };
  async function read<T extends { revision: number }>(name: string, args = {}): Promise<T> {
    const result = await call(name, args);
    if (result.error) throw Error("read-refusal " + name + " " + result.text);
    const answer = JSON.parse(result.text) as T;
    same("read-revision", kit.revision, answer.revision, name);
    return answer;
  }
  const kinds = new Set(Object.values(slice.elements).map(e => e.kind));
  const elements = [...kinds].flatMap(kind => kit.ofKind(kind));
  const ids = elements.map(e => e.id).sort();
  const summary = await read<ModelSummary>("bim_model_summary");
  same("read-id", slice.modelId, summary.modelId);
  same("read-count", ids.length, summary.elementCount + (plant ? 1 : 0));
  same("read-kinds", [...kinds].sort(), Object.keys(summary.countsByKind).sort());
  for (const kind of kinds) same("read-kind-count", kit.ofKind(kind).length, summary.countsByKind[kind], kind);

  const levels = new Map(kit.levels().map(l => [l.id, l]));
  const ft = (mm: number) => Math.round(mm / 304.8 * 100) / 100;
  // A whole-model query caps rows at 500 and ids at 200.
  const pages = ids.length <= 500 ? [ids] : Array.from({ length: Math.ceil(ids.length / 200) }, (_, i) => ids.slice(i * 200, i * 200 + 200));
  for (const page of pages) {
    const query = await read<{ revision: number; total: number; rows: ElementRow[] }>("bim_query_elements",
      ids.length <= 500 ? { limit: 500 } : { limit: 200, ids: page });
    same("read-total", page.length, query.total);
    same("read-ids", page, query.rows.map(row => row.id).sort());
    for (const { id, kind, facts } of query.rows) {
      const e = kit.get(id);
      same("read-kind", e.kind, kind, id);
      if (e.kind === "part") {
        same("read-type", e.typeId, facts.type_id, id);
        same("read-mark", e.mark, facts.mark, id);
        if (!e.planned) same("read-xy", [ft(e.position.x), ft(e.position.y)], [facts.x_ft, facts.y_ft], id);
      } else if (e.kind === "level") {
        same("read-level", [levels.get(e.id)?.name, ft(e.elevationMm)], [facts.name, facts.elevation_ft], id);
      } else if (e.kind === "run_segment") {
        same("read-system", e.systemId, facts.system, id);
        same("read-length", ft(Math.hypot(e.end.x - e.start.x, e.end.y - e.start.y, e.end.z - e.start.z)), facts.length_ft, id);
      }
    }
  }

  const issues = validateModel(state);
  const reported = await read<ReturnType<typeof validationIssues>>("bim_validation_issues", { limit: 500 });
  same("read-issues", issues.length, reported.total);
  same("read-open", issues.length, summary.openIssues);
  same("read-details", issues.slice(0, 500), reported.issues);

  const target = kit.ofKind("run_segment")[0] ?? kit.ofKind("part")[0] ?? elements[0];
  if (!target) {
    const missing = await call("bim_inspect_network", { element_id: "absent" });
    same("read-empty", true, missing.error && missing.text.includes("No element absent"));
    return 4;
  }
  const net = await read<NetworkInspection>("bim_inspect_network", { element_id: target.id });
  same("read-focus", [target.id, target.kind], [net.element.id, net.element.kind]);
  for (const row of [...net.connectedTo, ...net.pathToEquipment]) same("read-peer", kit.find(row.id)?.kind, row.kind, row.id);
  if (target.kind === "run_segment") {
    const peers = new Set(target.branches);
    for (const link of Object.values(target.links)) if (link) peers.add(link.elementId);
    for (const { a, b } of slice.connections) {
      if (a.elementId === target.id) peers.add(b.elementId);
      if (b.elementId === target.id) peers.add(a.elementId);
    }
    same("read-neighbors", [...peers].sort(), net.connectedTo.map(e => e.id).sort(), target.id);
  } else if (target.kind === "part") {
    const open = evaluateOpenEnds(state, { ids: [target.id], includeIntentional: true });
    same("read-ports", open.partConnectors.map(c => c.port).sort(), net.openConnectors?.map(c => c.port).sort(), target.id);
  }
  return 4;
}
