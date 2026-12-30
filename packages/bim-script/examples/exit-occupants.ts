// SPDX-License-Identifier: Apache-2.0
/** Synthetic comparison only. Confirm the uses, factors and code edition, and supply your own exit criteria, for real work. */
import { building, checks, defineScript, units } from "@permitzip/bim-script";

const { ft, mm } = units;

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  run(ctx) {
    ctx.note({ publicNote: "Count people for exits in three synthetic rooms and compare the count with ventilation." });
    const level = building.level(ctx, { name: "Exit count example", elevation: ft(0), buildingStory: false });
    // Outside the building in the Showcase demo.
    const room = (number: string, name: string, use: string, x: number, width: number, depth: number) => building.space(ctx, {
      level, number, name, use,
      outline: [[0, 0], [width, 0], [width, depth], [0, depth]].map(([dx = 0, dy = 0]) => ({ x: ft(800 + x + dx), y: ft(800 + dy) })),
    });
    const conference = room("X-101", "Conference", "conference_meeting", 0, 30, 30);
    const dining = room("X-102", "Dining", "restaurant_dining", 30, 50, 30);
    const corridor = room("X-103", "Corridor", "corridor", 80, 10, 30);

    // The corridor's use has no factor, so its count and the total are unknown, never zero.
    ctx.report("All three rooms", checks.exitOccupants(ctx, { spaces: [conference, dining, corridor] }));

    // Name the rooms an exit scenario covers. A person decides who uses which exit.
    const rooms = checks.exitOccupants(ctx, { spaces: [conference, dining] });
    ctx.report("Conference and dining", rooms);
    if (rooms.people !== null) {
      const north = Math.ceil(rooms.people / 2);
      const door = { kind: "level" as const, minimum: mm(815), clearWidth: { value: mm(900), verified: true, source: "Synthetic field log" } };
      ctx.report("Exit widths", checks.exitWidth(ctx, {
        criteria: {
          source: "Synthetic worksheet", maxCreditShare: 0.5, maxRise: mm(175), minRun: mm(270),
          qualifyingStairPerPerson: mm(7), otherStairPerPerson: mm(9), levelPerPerson: mm(5.5),
        },
        exits: [{ id: "North", ...door }, { id: "South", ...door }],
        scenarios: [{ name: "Both rooms full", occupants: rooms.people, assigned: { North: north, South: rooms.people - north } }],
      }));
    }
    ctx.label("Count people for exits in three rooms");
  },
});
