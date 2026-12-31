import type { ModelState } from "@permitzip/bim-kernel";
import { elementKindTable } from "@permitzip/bim-kernel";
import type { PackReadDef, PackReadScope, PackRefusal } from "@permitzip/bim-pack/runtime";
import { z } from "zod";
import { boringReadout, boringRecords, decodeBoring, type BoringReadout } from "./elements";
import { GEOTECH_KIND, GEOTECH_READ } from "./ids";
import { geotechShowcaseCommands } from "./showcase";

const refused = (words: string): PackRefusal => ({ refused: words });

const boringsInput = z.strictObject({ id: z.string().trim().min(1).optional() }).default({});
const showcaseInput = z.strictObject({
  levelId: z.string().trim().min(1),
  idPrefix: z.string().trim().min(1).optional(),
  origin: z.strictObject({ x: z.number().finite(), y: z.number().finite() }).optional(),
});

/** What a cut-down copy of the model leaves out that the answer would need, in words; null when nothing. */
function missing(scope: PackReadScope | undefined): string | null {
  if (scope?.complete) return null;
  const holds = (kind: string) => scope?.holdsAll(kind) === true;
  const table = elementKindTable();
  const kinds = [GEOTECH_KIND.boring, "site", ...table.kinds.filter((kind) => table.row(kind)?.surfaceQuery)].filter((kind) => !holds(kind));
  return kinds.length > 0 ? `This read needs every ${kinds.join(", every ")} in the model, and was given only some. Add them to reads.kinds in the script.` : null;
}

export interface BoringsRead {
  readonly borings: readonly BoringReadout[];
  /** Stored borings that can't be read, and why. */
  readonly unreadable: readonly { readonly id: string; readonly reason: string }[];
}

export function readBorings(model: ModelState): BoringsRead {
  const borings: BoringReadout[] = [];
  const unreadable: { id: string; reason: string }[] = [];
  for (const el of boringRecords(model.elements)) {
    const read = decodeBoring(el);
    const readout = read.ok ? boringReadout(model.elements, el.id) : null;
    if (readout) borings.push(readout);
    else unreadable.push({ id: el.id, reason: read.ok ? "It can't be read." : read.reason });
  }
  return { borings: borings.sort((a, b) => a.name.localeCompare(b.name)), unreadable };
}

export const GEOTECH_PACK_READS: readonly PackReadDef[] = [
  {
    id: GEOTECH_READ.borings,
    label: "Soil borings: layers, gaps, contacts and every water reading by depth and elevation, with cover under proposed grade",
    run(model, input, scope) {
      const parsed = boringsInput.safeParse(input ?? {});
      if (!parsed.success) return refused(`${GEOTECH_READ.borings} takes {} or { id }.`);
      const lacks = missing(scope);
      if (lacks) return refused(lacks);
      const all = readBorings(model);
      const { id } = parsed.data;
      if (id === undefined) return all;
      const borings = all.borings.filter((b) => b.id === id);
      const unreadable = all.unreadable.filter((b) => b.id === id);
      return borings.length + unreadable.length > 0 ? { borings, unreadable } : refused(`There is no boring ${id} in this model.`);
    },
  },
  {
    id: GEOTECH_READ.showcaseCommands,
    label: "Geotechnical: the commands that add its two synthetic borings and a section through them to a level",
    run(model, input) {
      const parsed = showcaseInput.safeParse(input);
      if (!parsed.success) return refused(`${GEOTECH_READ.showcaseCommands} takes { levelId, idPrefix?, origin? }.`);
      const level = model.elements[parsed.data.levelId];
      if (level?.kind !== "level") return refused(`${parsed.data.levelId} isn't a level in what this read can see.`);
      return { commands: geotechShowcaseCommands(parsed.data) };
    },
  },
];
