// SPDX-License-Identifier: Apache-2.0
/**
 * Showcase bases: named models anyone can open (`node scripts/devserver.mjs <id>`, or `BIM_DEV_MODEL=<id>`) and prove a concept
 * on. A base is built from commands or scripts, never a saved model file, so it rebuilds on every engine change and
 * its diff can be reviewed.
 *
 * Add a base: one builder plus one row in SHOWCASE_BASES. Add a proof: one row in a base's proofs (see
 * `bases/README.md`). `__tests__/showcase-bases.test.ts` builds every base and runs every proof.
 */
import { DEFAULT_SETTINGS, executeCommand, withUpgradePolicy, type ModelState, type Revision } from "@permitzip/bim-kernel";
import type { Pack } from "@permitzip/bim-kernel/packs";
import { createShowcaseDemoModel } from "@permitzip/bim-first-party/seed";
import { runScript, sliceModel, type ScriptDefinition } from "@permitzip/bim-script";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";
import { createArchOverhaulDemoModel } from "./arch-overhaul-demo";
import { CHESTER_PROOFS, CHESTER_STAGES } from "./bases/chester";
import { createElectricalDemoModel } from "./electrical-demo";
import { enlargedPlansDemoModel } from "./enlarged-plans-demo";
import { createMechanicalDetailsDemoModel } from "./mechanical-details-demo";

/** How big a base is: a proof says what scale it holds at. */
export type BaseScale = "detail" | "home" | "building" | "campus" | "plant";

/** What a proof found, in plain words. */
export interface ProofResult {
  readonly ok: boolean;
  readonly words: string;
}

/**
 * A concept proven on a base. `holds` proofs must pass. `gap` proofs record an engine gap, with the issue that tracks
 * it: they are expected to fail today, and the test asks for them to be promoted once they pass.
 */
export interface BaseProof {
  readonly id: string;
  readonly concept: string;
  readonly status: "holds" | "gap";
  readonly issue?: number;
  readonly check: (model: ModelState) => ProofResult;
}

export interface BaseBuildOptions {
  /** Opt-in add-ons the demo was started with. */
  readonly optIn?: readonly Pack[];
}

export interface ShowcaseBase {
  /** The `BIM_DEV_MODEL` value. */
  readonly id: string;
  readonly modelId: string;
  readonly title: string;
  readonly scale: BaseScale;
  readonly summary: string;
  /** The repo concepts this base exercises, in a few words each. */
  readonly shows: readonly string[];
  /** What the base leaves out on purpose (locations, people, real security detail). */
  readonly privacy: string;
  readonly build: (options?: BaseBuildOptions) => ModelState | Promise<ModelState>;
  readonly proofs: readonly BaseProof[];
}

/** An empty model, ready for a base's first command or script. */
export function emptyModel(modelId: string): ModelState {
  return { modelId, revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
}

/** Runs scripts in order, each on the model the one before left, and lands every edit batch. */
export async function modelFromScripts(modelId: string, scripts: readonly { readonly name: string; readonly script: ScriptDefinition }[]): Promise<ModelState> {
  const features = Object.values(PROTOCOL_FEATURES);
  const reads = new Set<string>(features);
  let m = emptyModel(modelId);
  for (const { name, script } of scripts) {
    const out = await runScript(script, {
      slice: sliceModel(m, script.manifest.reads, [], features),
      values: {},
      scriptHash: `${modelId}:${name}`,
    });
    if (out.kind !== "edits") throw new Error(`[showcase-bases] ${modelId}/${name} returned ${out.kind}, not edits`);
    for (const batch of out.batches) {
      const r = withUpgradePolicy((f) => reads.has(f), () => executeCommand(m, batch));
      if (!r.ok) throw new Error(`[showcase-bases] ${modelId}/${name}: ${batch.type}: ${r.error.message}`);
      m = { ...r.model, revision: (m.revision + 1) as Revision };
    }
  }
  return m;
}

export const SHOWCASE_BASES: readonly ShowcaseBase[] = [
  {
    id: "showcase",
    modelId: "showcase-demo",
    title: "Showcase Campus",
    scale: "campus",
    summary: "The flagship multi-trade campus with its data hall, sheets, copies and proposals.",
    shows: ["every trade together", "sheets and issue sets", "working copies and proposals", "opt-in add-ons"],
    privacy: "Synthetic.",
    build: (o) => createShowcaseDemoModel("showcase-demo", { optIn: o?.optIn ?? [] }),
    proofs: [],
  },
  {
    id: "chester",
    modelId: "chester",
    title: "519 Chester",
    scale: "home",
    summary: "A real 1983 one-storey house with an attached garage, modelled as it is so a designer can renovate it.",
    shows: ["a traced house as rooms", "furniture clearances in a home", "realistic view and walk mode", "finishes", "plain-word checks for non-BIM users"],
    privacy: "Street name only: no town, coordinates, owner or listing. Interior from photos without people.",
    build: () => modelFromScripts("chester", CHESTER_STAGES),
    proofs: CHESTER_PROOFS,
  },
  {
    id: "arch-overhaul",
    modelId: "arch-overhaul-demo",
    title: "Architecture overhaul demo",
    scale: "building",
    summary: "Architecture tools on a small building.",
    shows: ["walls, openings, rooms", "architecture sheets"],
    privacy: "Synthetic.",
    build: () => createArchOverhaulDemoModel("arch-overhaul-demo"),
    proofs: [],
  },
  {
    id: "electrical-plan",
    modelId: "electrical-plan-demo",
    title: "Electrical plan demo",
    scale: "building",
    summary: "Panels, circuits and devices on a plan.",
    shows: ["electrical plans and schedules"],
    privacy: "Synthetic.",
    build: () => createElectricalDemoModel("electrical-plan-demo"),
    proofs: [],
  },
  {
    id: "mechanical-details",
    modelId: "mechanical-details-demo",
    title: "CAD drafting showcase",
    scale: "detail",
    summary: "Sheet M-501: a rooftop unit on its curb and a ceiling exhaust fan, drafted by a script.",
    shows: ["drafting kit", "details on sheets"],
    privacy: "Synthetic.",
    build: () => createMechanicalDetailsDemoModel("mechanical-details-demo"),
    proofs: [],
  },
  {
    id: "enlarged-plans",
    modelId: "enlarged-plans-demo",
    title: "Enlarged plans demo",
    scale: "building",
    summary: "Callouts, sections and elevations that reference each other across sheets.",
    shows: ["callouts and view references"],
    privacy: "Synthetic.",
    build: () => enlargedPlansDemoModel(),
    proofs: [],
  },
];

/** The base with this id, if there is one. */
export function showcaseBase(id: string | undefined): ShowcaseBase | undefined {
  return id === undefined ? undefined : SHOWCASE_BASES.find((b) => b.id === id);
}
