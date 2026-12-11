// A rough price for the beam, through the kernel's cost kit: a price list held only in her browser (never in the
// model), one rate for the beam part, and the kernel's own takeoff multiplies it out. The rate is the ballpark from
// beam.ts: rough Dec 2026 numbers written into the app, not a quote.
import { priceTakeoff, type ModelState } from "@permitzip/bim-kernel";
import type { BeamResult } from "./beam";

export const PRICE_NOTE = "Ballpark: the beam, a post at each end and putting it in. Not a quote. Not counted: the engineer, the permit, patching the floor where the wall stood, or moving wires and ducts in the wall.";

/** The beam part's price in dollars, from the cost kit; null if the kit can't price it. */
export function priceBeam(model: ModelState, beamPartId: string, beam: BeamResult): number | null {
  const part = (model.elements as any)[beamPartId]; if (!part || !beam.ballpark) return null;
  const date = new Date().toISOString().slice(0, 10);
  const source: any = {
    id: "chester-ballpark", party: { kind: "design_firm", id: "chester", label: "519 Chester" }, basis: "estimate", currency: "USD", effectiveDate: date,
    visibility: { kind: "party_only" },
    rates: () => [{ typeId: part.typeId, measure: "qto.count", per: "ea", unitRate: { minor: beam.ballpark! * 100, currency: "USD" }, description: beam.pick?.section.name, provenance: { ownedBy: { party: "chester" }, source: "ballpark rates in the app, not a quote", date } }],
  };
  try {
    const priced: any = priceTakeoff(model, source.id, "chester", { sources: [source] } as any);
    const line = priced.lines.find((l: any) => l.typeId === part.typeId);
    return line ? line.amount.minor / 100 : null;
  } catch { return null; }
}
