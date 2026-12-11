// `--ask mock`: canned options so the whole Ask the house flow runs with no key and no network. They are written
// against the summary (not fixed ids), so they follow the house: two that Mutiny should pass and one it must refuse
// (the dining table set down on the sofa), which shows a refusal in plain words.
import type { Summary } from "./ask";

export function mockAnswer(house: Summary, request: string) {
  const piece = (n: string) => house.pieces.find(p => p.name === n);
  const sofa = piece("sofa"), dining = piece("dining table");
  const home = sofa?.room ?? house.rooms[0]?.name ?? "";
  const other = [...house.rooms].filter(r => r.name !== home && !/garage/i.test(r.name)).sort((a, b) => b.sqft - a.sqft)[0]?.name ?? home;
  return {
    reply: `Here are three ways to answer "${request.slice(0, 80)}". (Canned options: this build has no Worker.)`,
    options: [
      {
        pitch: "Warm lime plaster all round, and the tree's corner opened up to the window light.",
        actions: [
          { do: "finish", target: "walls", room: home, swatch: "Warm lime plaster" },
          ...(piece("tree") ? [{ do: "remove", piece: "tree" }] : []),
        ],
      },
      {
        pitch: `Oak underfoot, and a reading chair in the ${other.toLowerCase()} where the light is.`,
        actions: [
          { do: "finish", target: "floor", room: home, swatch: "Oak boards" },
          { do: "place", kind: "Armchair", room: other, x: null, y: null, turn: null },
        ],
      },
      {
        pitch: "Dining right in the middle of the sitting area, for long dinners by the fire.",
        actions: dining && sofa ? [{ do: "move", piece: "dining table", x: sofa.x, y: sofa.y }] : [],
      },
    ],
  };
}
