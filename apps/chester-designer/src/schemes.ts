// SPDX-License-Identifier: Apache-2.0
// A recipe is portable design intent. No element references, poses, commands or free-text notes.
import { z } from "zod";

export const starters = ["Open plan", "Keep the wall, refresh", "Entertainer", "Quiet library"] as const;
export const ideas = [
  "Cook at a freestanding island facing a connected living space.",
  "Leave the partition in place and brighten the living room.",
  "Open up the family room and centre the screen for movie night.",
  "Settle beside a reading lamp and fill the bookcase wall.",
];
export const choices = {
  wall: ["Remove", "Keep"],
  kitchen: ["Island", "Existing"],
  paint: ["Warm lime plaster", "Soft white paint", "Walnut panelling", "Cedar slats"],
  floor: ["Oak boards", "Walnut boards", "Terrazzo", "Limestone"],
  bookcases: ["v3a", "v3b"],
  furnishing: ["Reading nook", "Movie night", "Keep furniture", "Lounge"],
  laundry: ["Stacked", "Side by side"],
  breakers: ["Verify island supply", "Confirm laundry circuit", "Review screen supply", "Check lamp outlet"],
} as const;
export const targets: Record<keyof typeof choices, string> = {
  wall: "Family to Living doorway wall",
  kitchen: "Kitchen layout",
  paint: "Living room walls",
  floor: "Living room floor",
  bookcases: "Living to Hall opening",
  furnishing: "Living room furniture",
  laundry: "Laundry layout",
  breakers: "Breaker note",
};

function edit<K extends keyof typeof choices>(kind: K) {
  return z.strictObject({ kind: z.literal(kind), value: z.enum(choices[kind]) });
}
// Order is part of the format. Resolve faces and floors first, while rooms still have their original names.
export const editList = z.tuple([
  edit("paint"), edit("floor"), edit("kitchen"), edit("wall"), edit("bookcases"),
  edit("furnishing"), edit("laundry"), edit("breakers"),
]);
export type Edits = z.infer<typeof editList>;
export type Scheme = { name: string; edits: Edits };
export const localScheme = z.strictObject({ name: z.string().trim().min(1).max(44), edits: editList });
const localGallery = z.array(localScheme).max(24);
export const galleryKey = "chester.designer.schemes.v1";

function recipe(name: string, ...values: [
  Edits[0]["value"], Edits[1]["value"], Edits[2]["value"], Edits[3]["value"],
  Edits[4]["value"], Edits[5]["value"], Edits[6]["value"], Edits[7]["value"],
]): Scheme {
  const order = ["paint", "floor", "kitchen", "wall", "bookcases", "furnishing", "laundry", "breakers"];
  return { name, edits: editList.parse(values.map((value, i) => ({ kind: order[i], value }))) };
}
export const starterSchemes: readonly Scheme[] = [
  recipe(starters[0], "Warm lime plaster", "Oak boards", "Island", "Remove", "v3b", "Lounge", "Stacked", "Verify island supply"),
  recipe(starters[1], "Soft white paint", "Terrazzo", "Existing", "Keep", "v3a", "Keep furniture", "Side by side", "Confirm laundry circuit"),
  recipe(starters[2], "Cedar slats", "Limestone", "Existing", "Remove", "v3b", "Movie night", "Side by side", "Review screen supply"),
  recipe(starters[3], "Walnut panelling", "Walnut boards", "Existing", "Keep", "v3a", "Reading nook", "Stacked", "Check lamp outlet"),
];

export function forkScheme(parent: Scheme, name: string, occupied: readonly Scheme[]): Scheme {
  const copy = localScheme.parse({ ...parent, name });
  if ([...starterSchemes, ...occupied].some(s => s.name.toLowerCase() === copy.name.toLowerCase())) {
    throw Error("Give this design a different name.");
  }
  return copy;
}

export function readGallery(text: string | null): Scheme[] {
  const list = localGallery.parse(text ? JSON.parse(text) : []);
  // Reject ambiguous names even when local storage was hand-edited.
  return list.map((s, i) => forkScheme(s, s.name, list.slice(0, i)));
}

export function writeGallery(storage: Pick<Storage, "setItem">, list: Scheme[]) {
  const text = JSON.stringify(list);
  readGallery(text);
  storage.setItem(galleryKey, text);
}

export function schemeIdea(scheme: Scheme) {
  const index = starterSchemes.findIndex(s => s.name === scheme.name);
  return index >= 0 ? ideas[index] : [scheme.edits[0].value, scheme.edits[1].value, scheme.edits[5].value].join(" · ");
}
