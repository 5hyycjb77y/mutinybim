// SPDX-License-Identifier: Apache-2.0
/**
 * Concepts proven on 519 Chester. Each proof reads the built base and says what it found in plain words.
 * `holds`: must pass. `gap`: an engine gap with its issue; expected to fail until the engine closes it.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import { evaluateClashReport } from "@permitzip/bim-script";
import type { BaseProof } from "../../showcase-bases";

type Named = { readonly kind: string; readonly name?: string; readonly props?: Readonly<Record<string, unknown>> };
const ofKind = (m: ModelState, kind: string): readonly Named[] => Object.values(m.elements).filter((e) => e.kind === kind) as unknown as readonly Named[];

const ROOMS = ["Primary bedroom", "Ensuite", "W.I.C.", "Bath", "Bedroom", "Laundry", "Entry / hall", "Coat closet", "Family / kitchen", "Living / dining", "Garage"];

export const CHESTER_PROOFS: readonly BaseProof[] = [
  {
    id: "chester.rooms",
    concept: "A house traced from a listing plan closes into its named rooms, each with a ceiling.",
    status: "holds",
    check(m) {
      const names = ofKind(m, "space").map((s) => s.name ?? "");
      const missing = ROOMS.filter((r) => !names.includes(r));
      const ceilings = ofKind(m, "ceiling").length;
      const ok = missing.length === 0 && ceilings === ROOMS.length;
      return { ok, words: ok ? `All ${ROOMS.length} rooms close, each with a ceiling.` : `Missing rooms: ${missing.join(", ") || "none"}; ceilings: ${ceilings} of ${ROOMS.length}.` };
    },
  },
  {
    id: "chester.furniture-clearances",
    concept: "Furniture clearances work in a home: the clash report finds the one real problem (the dining chairs' pull-out runs into a wall) and nothing else.",
    status: "holds",
    check(m) {
      const report = evaluateClashReport(m, { types: ["hard", "clearance", "placement", "dedicated_space"] });
      const findings = report.findings ?? [];
      const ok = findings.length === 1 && findings[0]?.rule === "clearance-intrusion" && /F-DINING's chair pull-out/.test(findings[0].message);
      return { ok, words: `${findings.length} finding(s): ${findings.map((f) => f.message).join("; ") || "none"}.` };
    },
  },
  {
    id: "chester.walk-views",
    concept: "Every main room has a saved walkthrough, and the hero and corner views open in Realistic mode.",
    status: "holds",
    check(m) {
      const views = ofKind(m, "view");
      const walks = views.filter((v) => (v.name ?? "").startsWith("Walk - "));
      const realistic = views.filter((v) => v.props?.["visualStyle"] === "realistic");
      const ok = walks.length === 9 && realistic.length === 19;
      return { ok, words: `${walks.length} walkthroughs; ${realistic.length} realistic views.` };
    },
  },
  {
    id: "chester.no-location",
    concept: "A real house can be a public base: the model carries no site location or coordinates.",
    status: "holds",
    check(m) {
      const text = JSON.stringify(m);
      const ok = !/latitudeDeg|longitudeDeg/.test(text);
      return { ok, words: ok ? "No site location in the model." : "The model carries a site location." };
    },
  },
  {
    id: "chester.view-lighting",
    concept: "A saved realistic view keeps the lighting it was made with (afternoon, morning).",
    status: "gap",
    issue: 902,
    check(m) {
      const views = ofKind(m, "view").filter((v) => v.props?.["visualStyle"] === "realistic");
      const kept = views.filter((v) => v.props?.["lightingPreset"] !== undefined).length;
      return { ok: kept === 14, words: `${kept} of 14 views made with a lighting preset kept it.` };
    },
  },
];
