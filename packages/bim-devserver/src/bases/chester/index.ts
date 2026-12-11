// SPDX-License-Identifier: Apache-2.0
/** 519 Chester: the stages that build it, in order, and the concepts proven on it. */
import type { ScriptDefinition } from "@permitzip/bim-script";
import type { BaseProof } from "../../showcase-bases";
import house from "./house";
import finishes from "./finishes";
import furniture from "./furniture";
import { CHESTER_PROOFS } from "./proofs";

export const CHESTER_STAGES: readonly { readonly name: string; readonly script: ScriptDefinition }[] = [
  { name: "house", script: house },
  { name: "finishes", script: finishes },
  { name: "furniture", script: furniture },
];

export { CHESTER_PROOFS };
export type { BaseProof };
