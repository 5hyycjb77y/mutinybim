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

// ---- the shower: every word the Shower tab and its sheet say ----
const EIGHTHS: Record<number, string> = { 1: "⅛", 2: "¼", 3: "⅜", 4: "½", 5: "⅝", 6: "¾", 7: "⅞" };
/** Inches to the nearest eighth: 28 ½ in. */
export const inch = (n: number) => { const t = Math.round(n * 8), w = Math.floor(t / 8), f = t % 8; return `${w || !f ? w : ""}${f ? (w ? " " : "") + EIGHTHS[f] : ""} in`; };
export const gpm = (n: number) => `${n.toFixed(1)} gpm`;
const SRC = { irc: "IRC 2021", nec: "NEC 2023", ipc: "IPC Table 709.1 (Mutiny's code library)" };
/** Code numbers are design guidance with their source named, never an approval. */
export const CODE_NOTE = "Design guidance with its source named; local code may differ, and the plumber, electrician and inspector have the last word.";
export const SPLASH_LABEL = "estimate, not CFD";
export const SHOWER_WORDS = {
  title: "Shower",
  lede: "The bath and the ensuite, as showers. Every change is checked by the house before it lands; drag the glass to set the way in.",
  rooms: { bath: "Bath", ensuite: "Ensuite" } as Record<string, string>,
  layouts: { tub: "Keep a tub (tub and shower)", shower: "Take the tub out (walk-in)" } as Record<string, string>,
  glass: { none: "No glass", fixed: "Fixed panel", slider: "Slider", hinged: "Hinged door" } as Record<string, string>,
  drains: { centre: "Centre", wet: "Under the water", "linear-wet": "Long drain at the wet end", "linear-entry": "Long drain at the way in" } as Record<string, string>,
  benches: { none: "No seat", end: "Seat at the dry end", corner: "Corner seat", recessed: "Seat set into the wall" } as Record<string, string>,
  niches: { none: "No niche", back: "Niche in the back wall", end: "Niche in the wet-end wall" } as Record<string, string>,
  thresholds: { curb: "Curb (4 in)", curbless: "Curbless, level with the floor" } as Record<string, string>,
  wetEnd: { left: "Water on the left", right: "Water on the right" } as Record<string, string>,
  together: { all: "All at once", one: "One at a time" } as Record<string, string>,
  outlets: { rain: "Rain head", hand: "Handheld", sprays: "Body sprays" } as Record<string, string>,
  metals: { chrome: "Polished chrome", black: "Matte black", nickel: "Brushed nickel", brass: "Brushed brass" } as Record<string, string>,
  colours: { natural: "As it comes", sage: "Sage", clay: "Clay", sea: "Sea glass", ink: "Ink" } as Record<string, string>,
  grouts: { white: "White grout", grey: "Warm grey grout", charcoal: "Charcoal grout" } as Record<string, string>,
  tiles: { subway: "3 × 12 in subway", large: "12 × 24 in large format", zellige: "4 × 4 in handmade square", slab: "Big slabs, no grout" } as Record<string, string>,
  // Refusals: the house says no, and why.
  tooBig: (way: string, room: number, want: number) => `Too big for the room: it's ${inch(room)} ${way}, and the shower wants ${inch(want)}.`,
  sliver: (gap: number, full: number, most: number) => `That leaves a ${inch(gap)} sliver beside the shower: go wall to wall (${inch(full)}) or ${inch(most)} or less, so a short end wall fits.`,
  tooSmall: (inside: string) => `Under the smallest shower the code allows: 30 in each way inside and 900 sq in (${SRC.irc} P2708.1). This one is ${inside} inside.`,
  entryNarrow: (entry: number) => `The way in would be ${inch(entry)}: a shower needs at least 22 in clear to step in (${SRC.irc} P2708.1).`,
  glassShort: (g: number) => `A glass panel narrower than 12 in can't be held steady (${inch(g)}). Go wider, or take the glass off.`,
  leafWide: (w: number) => `A ${inch(w)} glass door is too heavy for its hinges: about 36 in is the most (typical hardware).`,
  hingedOnTub: "A hinged glass door can't swing over the tub's edge: pick a fixed screen or a slider.",
  tubOnly: (what: string) => `With the tub in, there's no ${what}: take the tub out for that.`,
  benchEntry: (clear: number) => `The seat would leave ${inch(clear)} to step past at knee height: under the 22 in a way in needs. Move the glass, or pick another seat.`,
  drainUnder: (what: string) => `The drain would sit under the ${what}: refused. Pick another drain spot or another seat; the drain won't move by itself.`,
  doorInside: "The bathroom door would open into the shower: refused. Make it smaller or put it on another wall.",
  recessNoWall: "The dry end is the new short wall: a seat set into the wall needs a real wall behind it.",
  recessOutside: "That's an outside wall: a seat or niche cut into it loses the insulation and sweats in winter. Use an inside wall.",
  nicheOutside: "That's an outside wall: a niche there replaces insulation and sweats in winter. Put it in the back wall or an inside wall.",
  nicheNoWall: "There's no wall there to set a niche into.",
  // Checks in plain words.
  okEntry: (entry: number) => `The way in is ${inch(entry)} wide.`,
  stepOut: (room: number) => `Room to step out: ${inch(room)} in front of the way in (24 in is the usual minimum, ${SRC.irc} R307.1).`,
  stepOutShort: (room: number) => `Only ${inch(room)} to step out into before the wall: 24 in is the usual minimum (${SRC.irc} R307.1).`,
  doorSwing: "The bathroom door swings through where you step out: someone opening it would catch you dripping.",
  doorClear: "The bathroom door swings clear of where you step out.",
  doorAssumed: "Doors are taken to swing into the room, hinged at the side nearest a corner: the plan doesn't say which way they open.",
  showerDoorHits: (what: string) => `The shower door would hit ${what} as it swings open.`,
  showerDoorClear: (leaf: number) => `The ${inch(leaf)} shower door swings out clear (shower doors open outward, common rule).`,
  device: (name: string, d: number) => `${name} is ${inch(d)} from the shower's way in: inside the 3 ft zone kept clear of plugs and switches (${SRC.nec} 406.9(C), 404.4(C)). Move it, or check with the electrician.`,
  deviceOk: (name: string, d: number) => `${name} is ${inch(d)} from the way in: outside the 3 ft wet zone.`,
  deviceAssumed: "The plan has no switches or plugs: the switch is assumed beside the door on its latch side, 48 in up.",
  windowIn: "A window sits inside the shower: its glass must be safety glass (it's within 60 in of the floor you stand on, IRC R308.4.5) and the sill must shed water. Wrap the jambs in waterproofing.",
  splash: (share: number) => `${(share * 100).toFixed(1)}% of the spray gets out of the shower (${SPLASH_LABEL}).`,
  splashShut: "With the door shut, the spray stays in (gaps and seals aren't modelled).",
  splashFix: "Widen the glass, turn the sprays down, or move the head toward the wet end.",
  trap: (row: string, size: number, flow: number, outlets: number) => `Drain trap at least ${inch(size)}: ${flow.toFixed(1)} gpm from ${outlets} outlet${outlets > 1 ? "s" : ""} running together (${row.toLowerCase()}, ${SRC.ipc}).`,
  trapTub: (size: number) => `Tub drain trap ${inch(size)} (bathtub, ${SRC.ipc}).`,
  trapOver: "More water than the table goes: the plumber sizes this one.",
  flowCap: "Each head is held to 2.5 gpm (federal limit, and IPC 604.4).",
  fallPoint: (fall: number, run: number) => `The floor falls ${inch(fall)} from the far corner to the drain (${inch(run)} at ¼ in per ft).`,
  fallLinear: (fall: number, run: number) => `The floor falls one way, ${inch(fall)} over ${inch(run)} to the long drain (¼ in per ft): big tiles work.`,
  fallSteep: (perFt: number) => `Near the wet wall the floor drops ${perFt.toFixed(2)} in per ft with a level edge: steeper underfoot than the usual ½ in.`,
  curbless: (depth: number) => `Curbless on a slab: the slab is cut and dropped about ${inch(depth)} under the shower so the floor can fall to the drain. Messy, but common.`,
  curbFall: (fall: number) => `The curb (4 in) stands above the ${inch(fall)} the floor rises to: water stays in.`,
  benchOk: (what: string) => `The ${what} sits clear of the drain and the way in.`,
  recessWall: (call: string, behind: string) => `The seat goes into the wall: ${call} It takes about 16 in out of the ${behind} behind it.`,
  nicheWall: (call: string) => `The niche goes between two studs (about 14 ½ in wide inside): ${call}`,
  nicheWet: "Keep it clear of the valve and pipes in the wet wall: the plumber marks them first.",
  tubOut: "The tub comes out; the shower pan, waterproofing and tile go in its place.",
  keepTub: "The tub stays; the shower is over it.",
  notInHouse: "Not in the house yet. Put it in to check it against the walls, the door and everything else.",
  inHouse: "In the house: Mutiny checks it against the walls, the doors and everyone's elbow room.",
  assumptions: "Assumed, and said so: the tub alcove's place in the bath, outlet flows past the rain head (handheld 1.8 gpm, each body spray 1.3 gpm), nozzle sizes, and that doors swing in. Model numbers are made up for the app.",
  priceNote: "Rough, installed, Dec 2026 ballpark through the cost kit: not a quote. Not counted: moving the drain line under the slab, the permit, or surprises behind the tile.",
  sheetNote: "Design only. Every size is checked against the plan of the house, not measured on site. Code numbers are guidance with their source named; the trades and the inspector confirm.",
};
