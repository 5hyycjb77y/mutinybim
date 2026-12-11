// Plain words. Mutiny reports in a builder's shorthand ("F-SOFA passes 0'-4 1/2" into wall Wall"); she reads
// "The sofa sits 4 ½ in into the wall." Every name, length and kernel phrase she could see goes through here.
import type { House, Problem } from "./house";

const FRAC: Record<string, string> = { "1/2": "½", "1/4": "¼", "3/4": "¾", "1/8": "⅛", "3/8": "⅜", "5/8": "⅝", "7/8": "⅞" };
/** 0'-4 1/2" → 4 ½ in; 3'-0" → 3 ft; 1'-6" → 1 ft 6 in. */
export function length(feet: string, inches: string, frac?: string): string {
  const f = Number(feet), i = Number(inches), q = frac ? (FRAC[frac] ?? frac) : "";
  if (!q && frac) return `${f ? `${f} ft ` : ""}${i} ${frac} in`;
  const inch = i || q ? `${i || ""}${q ? (i ? " " : "") + q : ""} in` : "";
  return f ? `${f} ft${inch ? " " + inch : ""}` : inch || "0 in";
}
// The wording a sixteenth-of-an-inch check uses ("1 3/16") has odd fractions too: say them as a decimal-free fraction.
const LEN = /(\d+)'-(\d+)(?: (\d+\/\d+))?"/g;

export const cm = (m: number) => `${Math.round(m * 100)} cm`;
export const ftin = (m: number) => { const t = Math.round(m / 0.0254); return `${Math.floor(t / 12)}′${t % 12 ? ` ${t % 12}″` : ""}`; };
export const area = (m2: number) => `${Math.round(m2 * 10.7639)} sq ft`;

/** "F-SOFA" → "the sofa"; anything else Mutiny might name, in a person's words. */
export function plain(house: House, message: string): string {
  let t = message;
  const marks = house.furniture().filter(p => p.mark).sort((a, b) => b.mark!.length - a.mark!.length);
  for (const p of marks) t = t.split(p.mark!).join(`the ${p.name}`);
  // Unmarked pieces are named by their kind ("Sofa 213×97"): one name may stand for several, so say the kind.
  const kinds = [...new Map(house.furniture().filter(p => !p.mark).map(p => [String((house.el(house.el(p.id).typeId) as any)?.definition?.familyName ?? ""), p.name.replace(/ \(\d+\)$/, "")])).entries()].filter(([k]) => k).sort((a, b) => b[0].length - a[0].length);
  for (const [kind, name] of kinds) t = t.split(kind).join(`the ${name}`);
  t = t
    .replace(/\bwall Wall\b/g, "the wall").replace(/\bwall [A-Z][\w-]*\b/g, "the wall")
    .replace(/\bthe the\b/g, "the")
    .replace(/ passes /g, " sits ").replace(/ is ([^ ]+ [^ ]+|[^ ]+) into /g, " is $1 into ")
    .replace(/\s*\([^()]*\b(front|back|side|left|right|top)\)/g, "")
    .replace(LEN, (_m, f, i, fr) => length(f, i, fr))
    .replace(/'s ([a-z][\w -]*?)( zone)?\b/g, "'s $1");
  return t.charAt(0).toUpperCase() + t.slice(1).replace(/\.?$/, ".");
}

export function problemWords(house: House, problems: Problem[]): string[] { return problems.map(p => plain(house, p.message)); }

/** The pieces' own names, from their part type's family name: "Sofa" → "sofa", "Tub chair" → "tub chair". */
export function nameFurniture(house: House) {
  const seen = new Map<string, number>();
  for (const p of (Object.values(house.raw.elements) as any[]).filter(e => e.kind === "part")) {
    const d = (house.raw.elements as any)[p.typeId]?.definition;
    const base = String(d?.familyName ?? "piece").replace(/\s+\d+\s*×\s*\d+$/, "").toLowerCase().replace(/^christmas tree$/, "tree");
    const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
    house.names.set(p.id, n > 1 ? `${base} (${n})` : base);
  }
}

// ---- walls and beams: what she reads on the wall card ----
export const VERDICT_WORDS: Record<"outside" | "likely" | "maybe" | "unlikely", { tag: string; head: string }> = {
  likely: { tag: "Likely holds up the ceiling", head: "This wall likely holds up the ceiling and roof" },
  maybe: { tag: "Might carry some", head: "This wall might carry some of the ceiling" },
  unlikely: { tag: "Holds nothing up", head: "This wall likely holds nothing up" },
  outside: { tag: "Outside wall", head: "An outside wall" },
};
export const DESIGN_LEVEL = "Design-level, unverified: confirm the framing on site.";
export const STAMP = "Needs an engineer's stamp and a permit before anyone cuts.";
export const money = (d: number) => `$${Math.round(d).toLocaleString("en-US")}`;
export const pounds = (lb: number) => `${(Math.round(lb / 10) * 10).toLocaleString("en-US")} lb`;
/** Feet and inches to the nearest inch: 10 ft 5 in. */
export const feet = (m: number) => { const t = Math.round(m / 0.0254), f = Math.floor(t / 12), i = t % 12; return `${f} ft${i ? ` ${i} in` : ""}`; };
export const pct = (r: number) => `${Math.round(r * 100)}%`;
