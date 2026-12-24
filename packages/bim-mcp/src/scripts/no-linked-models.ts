import { summarizeLinkedModels, type ModelState } from "@permitzip/bim-kernel";
import type { ScriptToolHost } from "../host";

type LinkedRead = Awaited<ReturnType<NonNullable<ScriptToolHost["linkedSurfaces"]>>>;

/**
 * True only when the host says its list of links is empty and nothing contradicts it. A copy of a model can sit on a
 * host that never had its links: its levels and views still name them, so an empty list there proves nothing.
 */
export function hasNoLinkedModels(read: LinkedRead, model: ModelState): boolean {
  return read.registrationEmpty === true && read.sources.length === 0 && read.note === null &&
    summarizeLinkedModels([], model.elements).length === 0;
}
