import { ANALYTICAL_SOURCE_IDS_KEY, ANALYTICAL_SOURCE_MODEL_KEY, ANALYTICAL_STAND_IN_KEY, LINKED_WALL_ROOM_DETECTOR_ID,
  elementValues, summarizeLinkedModels, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import type { ScriptToolHost } from "../host";

type LinkedRead = Awaited<ReturnType<NonNullable<ScriptToolHost["linkedSurfaces"]>>>;

/** Fields that say a record came from, or sits on, a linked model's element: hosts, copies, imports and stand-ins. */
const LINK_FIELDS: ReadonlySet<string> = new Set(["referenceId", "linkedModelId", "ifcReferenceId", "linkedCopy",
  ANALYTICAL_STAND_IN_KEY, ANALYTICAL_SOURCE_MODEL_KEY, ANALYTICAL_SOURCE_IDS_KEY]);
/** A linked element's key, as a dimension stores it, and how a space says it was made from a linked model. */
const isLinkText = (text: string) => /^linked:\S/.test(text) || text === "from_linked_room" || text === LINKED_WALL_ROOM_DETECTOR_ID;

/** Looks at every depth, so a link named somewhere new under one of these names still counts. */
function mentionsLink(value: unknown): boolean {
  if (typeof value === "string") return isLinkText(value);
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Readonly<Record<string, unknown>>;
  for (const field in fields) if (LINK_FIELDS.has(field) && fields[field] || mentionsLink(fields[field])) return true;
  return false;
}

function namesLink(element: BimElement): boolean {
  if (element.kind === "view_template" && Object.keys(element.props?.references ?? {}).length > 0) return true;
  return mentionsLink(element);
}

/**
 * True only when the host says its list of links is empty and nothing in the model contradicts it. A copy of a model
 * can sit on a host that never had its links: its records still name them, so an empty list there proves nothing.
 */
export function hasNoLinkedModels(read: LinkedRead, model: ModelState): boolean {
  return read.registrationEmpty === true && read.sources.length === 0 && read.note === null &&
    summarizeLinkedModels([], model.elements).length === 0 && !elementValues(model.elements).some(namesLink);
}
