/**
 * @jest-environment node
 *
 * Card 11.1: people for exits come from the occupant load factor, not from the ventilation density.
 * Worked by hand: 900 ft² / 15 = 60 (ventilation: 0.9 × 50 = 45). 1,500 ft² / 15 = 100 (ventilation: 1.5 × 70 = 105).
 */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, executeCommand, organizationOf, withUpgradePolicy, type Command, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { BUILTIN_SPACE_USES, exitOccupantsOf } from "@permitzip/bim-library";
import { building, checks, defineScript, runScript, sliceModel, units, type ExitOccupantsReport, type ScriptContext } from "@permitzip/bim-script";
import { SERVER_FEATURES } from "@permitzip/bim-sync";

installFirstPartyAddOns();

const EMPTY: ModelState = { modelId: "exit-people", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
const rect = (x: number, y: number, w: number, d: number) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]].map(([a = 0, b = 0]) => ({ x: units.ft(a), y: units.ft(b) }));

type Room = (id: string, use: string | undefined, w: number, d: number, more?: object) => string;
async function script<T>(body: (ctx: ScriptContext, room: Room) => T, reads: object = { all: true }, start = EMPTY): Promise<{ got: T }> {
  let got: { value: T } | null = null;
  const def = defineScript({
    kind: "layout", reads, parameters: {},
    run(ctx) {
      const level = start === EMPTY ? building.level(ctx, { id: "L1", name: "Level 1", elevation: units.ft(0) }) : "L1";
      let x = 0;
      got = { value: body(ctx, (id, use, w, d, more = {}) => building.space(ctx, { id, level, number: id, name: "", ...(use ? { use } : {}), outline: rect((x += 200), 0, w, d), ...more })) };
      ctx.label("count");
    },
  });
  await runScript(def, { slice: sliceModel(start, def.manifest.reads, [], SERVER_FEATURES), values: {}, scriptHash: "sha256:exit-people" });
  if (!got) throw new Error("the script did not run the read");
  return { got: (got as { value: T }).value };
}
/** Two 30 × 30 ft conference rooms, saved. */
function saved(): ModelState {
  const outline = [[0, 0], [9144, 0], [9144, 9144], [0, 9144]].map(([x = 0, y = 0]) => ({ x, y }));
  const use = { libraryId: "builtin:space-uses", useId: "conference_meeting", name: "Conference and meeting rooms" };
  const commands: Command[] = [
    { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 } as Command,
    { type: "create_space", spaces: ["101", "102"].map((id) => ({ spaceId: id, number: id, name: "", levelId: "L1", outline, use })) } as Command,
  ];
  return withUpgradePolicy(() => true, () => commands.reduce((model, c) => {
    const r = executeCommand(model, c);
    if (!r.ok) throw new Error(r.error.message);
    return r.model;
  }, EMPTY));
}
const row = (r: ExitOccupantsReport, id: string) => r.rows.find((x) => x.spaceId === id);

describe("checks.exitOccupants", () => {
  it("counts a conference room as 60 for exits and 45 for ventilation, and 1,500 ft² of dining as 100", async () => {
    const { got } = await script((ctx, room) => {
      room("101", "conference_meeting", 30, 30);
      room("102", "restaurant_dining", 50, 30);
      return checks.exitOccupants(ctx);
    });
    expect(got).toMatchObject({ status: "counted", people: 160, knownPeople: 160, notes: [] });
    expect(row(got, "101")).toMatchObject({ people: 60, ventilationPeople: 45, areaFt2: 900, factor: { ft2PerPerson: 15, area: "net", source: "IBC 2021 Table 1004.5", verified: false }, reason: null });
    expect(row(got, "102")).toMatchObject({ people: 100, ventilationPeople: 105 });
  });

  it("reads a corridor with no factor as unknown, never 0, and so the total", async () => {
    const { got } = await script((ctx, room) => {
      room("101", "conference_meeting", 30, 30);
      room("103", "corridor", 50, 10);
      return { all: checks.exitOccupants(ctx), one: checks.exitOccupants(ctx, { spaces: ["101"] }) };
    });
    expect(got.all).toMatchObject({ status: "unknown", people: null, knownPeople: 60 });
    expect(row(got.all, "103")).toMatchObject({ people: null, factor: null, reason: 'No occupant load factor is stored for "Corridors".' });
    // Control: naming only the room that can be counted leaves the corridor out.
    expect(got.one).toMatchObject({ status: "counted", people: 60 });
  });

  it("never takes the ventilation density or a typed count in place of a factor", async () => {
    const { got } = await script((ctx, room) => {
      room("bar", "bar_cocktail", 30, 30);
      room("typed", "corridor", 30, 30, { occupants: 12 });
      room("over", "conference_meeting", 30, 30, { occupants: 80 });
      room("under", "conference_meeting", 30, 30, { occupants: 8 });
      return checks.exitOccupants(ctx);
    });
    expect(row(got, "bar")).toMatchObject({ people: null, ventilationPeople: 90 });
    expect(row(got, "typed")).toMatchObject({ people: null, ventilationPeople: 12 });
    expect(row(got, "under")).toMatchObject({ people: 60, ventilationPeople: 8 });
    expect(got.notes).toEqual(["over: 80 people are typed on the space, more than the 60 from the factor."]);
  });

  it("says why a space with no use or no outline is unknown", async () => {
    const { got } = await script((ctx, room) => {
      room("no-use", undefined, 10, 10);
      room("undrawn", "conference_meeting", 10, 10, { outline: undefined });
      return checks.exitOccupants(ctx);
    });
    expect(row(got, "no-use")?.reason).toBe("No space use is set.");
    expect(row(got, "undrawn")).toMatchObject({ people: null, areaFt2: null, reason: "It isn't drawn yet, so it has no area." });
    expect(got.people).toBeNull();
  });

  it("rounds up per space, and says when a factor is for gross floor area", async () => {
    const { got } = await script((ctx, room) => {
      room("small", "conference_meeting", 1, 2);
      room("just-over", "conference_meeting", 30.1, 30);
      room("office", "office_space", 30, 20);
      return checks.exitOccupants(ctx);
    });
    expect([row(got, "small")?.people, row(got, "just-over")?.people, row(got, "office")?.people]).toEqual([1, 61, 4]);
    expect(got.notes).toEqual([expect.stringMatching(/^office: the factor is for gross floor area/)]);
  });

  it("feeds checks.exitWidth, which refuses an unknown count", async () => {
    const { got } = await script((ctx, room) => {
      room("101", "conference_meeting", 30, 30);
      room("103", "corridor", 50, 10);
      const width = (people: number | null) => checks.exitWidth(ctx, {
        criteria: { source: "test", maxCreditShare: 1, maxRise: units.mm(175), minRun: units.mm(270), qualifyingStairPerPerson: units.mm(7), otherStairPerPerson: units.mm(9), levelPerPerson: units.mm(5) },
        exits: [{ id: "A", kind: "level", minimum: units.mm(800), clearWidth: { value: units.mm(900), verified: true, source: "test" } }],
        scenarios: [{ name: "Day", occupants: people as number, assigned: { A: people as number } }],
      }).scenarios[0]?.occupants;
      const unknown = checks.exitOccupants(ctx).people;
      expect(() => width(unknown)).toThrow(/occupant count/);
      return width(checks.exitOccupants(ctx, { spaces: ["101"] }).people);
    });
    expect(got).toBe(60);
  });

  it("refuses a partial read, an unknown space, an empty list and a misspelt option", async () => {
    await expect(script((ctx) => checks.exitOccupants(ctx), { kinds: ["level"] }, saved())).rejects.toThrow(/reads: \{ all: true \}/);
    await expect(script((ctx) => checks.exitOccupants(ctx, { spaces: ["nope"] }))).rejects.toThrow(/"nope" isn't a space/);
    await expect(script((ctx) => checks.exitOccupants(ctx, { spaces: [] }))).rejects.toThrow(/at least one space/);
    await expect(script((ctx) => checks.exitOccupants(ctx, { space: ["101"] } as never))).rejects.toThrow(/did you mean "spaces"/);
  });
});

describe("exitOccupantsOf on stored models", () => {
  const patch = (m: ModelState, id: string, change: object): ModelState => ({ ...m, elements: { ...m.elements, [id]: { ...m.elements[id], ...change } as never } });
  const at = (x: number, w: number, d: number) => [[x, 0], [x + w, 0], [x + w, d], [x, d]].map(([a = 0, b = 0]) => ({ x: a * 304.8, y: b * 304.8 }));

  it("counts a split room once, through its sub-rooms, and never drops floor they leave out", () => {
    const m = saved();
    const nested = patch(patch(m, "101", { bounds: { kind: "outline", outline: at(200, 30, 60) } }), "102", { parentId: "101", bounds: { kind: "outline", outline: at(200, 30, 30) } });
    const half = exitOccupantsOf(nested);
    expect(half).toMatchObject({ people: null, knownPeople: 60 });
    expect(row(half, "101")).toMatchObject({ areaFt2: 900, people: null, reason: "No sub-room covers this floor." });
    // Control: a sub-room that fills its parent, less a wall.
    const full = patch(nested, "102", { bounds: { kind: "outline", outline: at(200, 30, 59.5) } });
    expect(exitOccupantsOf(full)).toMatchObject({ status: "counted", people: 119 });
    expect(exitOccupantsOf(full, { spaces: ["101", "102"] }).people).toBe(119);
    // Three deep, naming the outermost: the middle one's bare floor still counts as unknown.
    const middle = patch(nested, "102", { bounds: { kind: "outline", outline: at(200, 30, 60) } });
    const deep = { ...middle, elements: { ...middle.elements, "103": { ...middle.elements["102"], id: "103", number: "103", parentId: "102", bounds: { kind: "outline", outline: at(200, 30, 30) } } as never } };
    for (const spec of [{}, { spaces: ["101"] }]) expect(exitOccupantsOf(deep, spec)).toMatchObject({ people: null, knownPeople: 60 });
  });

  it("doesn't count overlapping sub-rooms as covering the whole room, or count their people twice", () => {
    const sub = (m: ReturnType<typeof saved>, id: string, outline: ReturnType<typeof at>) => ({ ...m, elements: { ...m.elements, [id]: { ...m.elements["102"], id, number: id, parentId: "101", bounds: { kind: "outline", outline } } as never } });
    const whole = patch(saved(), "101", { bounds: { kind: "outline", outline: at(200, 30, 60) } });
    const read = (...outlines: ReturnType<typeof at>[]) => exitOccupantsOf(outlines.reduce((m, outline, i) => sub(m, `10${i + 2}`, outline), whole), { spaces: ["101"] });
    // Two sub-rooms drawn in the same place leave half the room out.
    const twins = read(at(200, 30, 30), at(200, 30, 30));
    expect(twins.people).toBeNull();
    expect(twins.rows.map((r) => r.reason)).toEqual([null, null, "No sub-room covers this floor.", expect.stringMatching(/counted twice/)]);
    // The whole room covered, and a third of it twice.
    const lapped = read(at(200, 30, 40), at(200, 30, 60));
    expect(lapped.people).toBeNull();
    expect(lapped.rows.at(-1)).toMatchObject({ people: null, areaFt2: expect.closeTo(1200, 0) });
  });
  it("isn't pushed up a person by a followed room's rounded area, and is unknown when that room is gone", () => {
    // 750 ft² is 69.677 m², stored as 69.68: 50.002 people at 15 ft² each.
    const m = saved();
    const room = { id: "R1", kind: "room", version: 1, number: "R1", name: "", levelId: "L1", outline: at(0, 30, 25), areaSqM: 69.68 };
    const follows = patch({ ...m, elements: { ...m.elements, R1: room as never } }, "101", { bounds: { kind: "rooms", roomIds: ["R1"] } });
    expect(row(exitOccupantsOf(follows), "101")?.people).toBe(50);
    expect(row(exitOccupantsOf(patch(follows, "101", { bounds: { kind: "rooms", roomIds: ["R1", "R2"] } })), "101")).toMatchObject({ people: null, reason: "A room it follows is gone, so its area is incomplete." });
  });

  it("stays unknown when a split room follows a room that is gone, whatever its sub-rooms cover", () => {
    const m = saved();
    const room = { id: "R1", kind: "room", version: 1, number: "R1", name: "", levelId: "L1", outline: at(0, 30, 25), areaSqM: 69.68 };
    const split = (...roomIds: string[]) => exitOccupantsOf(patch(patch({ ...m, elements: { ...m.elements, R1: room as never } }, "101", { bounds: { kind: "rooms", roomIds } }), "102", { parentId: "101", bounds: { kind: "outline", outline: at(0, 30, 25) } }), { spaces: ["101"] });
    for (const roomIds of [["R1", "R2"], ["R2"]]) {
      const got = split(...roomIds);
      expect(got).toMatchObject({ status: "unknown", people: null, knownPeople: 50 });
      expect(row(got, "101")).toMatchObject({ people: null, reason: "A room it follows is gone, so floor outside its sub-rooms can't be ruled out." });
    }
    expect(split("R1")).toMatchObject({ status: "counted", people: 50 });
    // There, but with no area to compare.
    room.outline = []; room.areaSqM = 0;
    expect(split("R1")).toMatchObject({ status: "unknown", people: null, knownPeople: 50 });
  });

  it("says when sub-rooms share a little floor, as the people there are counted twice", () => {
    const m = saved();
    const split = (d: number) => {
      const whole = patch(m, "101", { bounds: { kind: "outline", outline: at(200, 30, 60) } });
      const a = patch(whole, "102", { parentId: "101", bounds: { kind: "outline", outline: at(200, 30, 30 + d) } });
      const upper = at(200, 30, 30).map((p) => ({ x: p.x, y: p.y + 30 * 304.8 }));
      return exitOccupantsOf({ ...a, elements: { ...a.elements, "103": { ...a.elements["102"], id: "103", number: "103", bounds: { kind: "outline", outline: upper } } as never } }, { spaces: ["101"] });
    };
    expect(split(0.5).status).toBe("counted");
    expect(split(0.5).notes).toEqual([expect.stringMatching(/^101: its sub-rooms share 15 ft² of floor.*may be a little high/)]);
    expect(split(0).notes).toEqual([]);
  });

  it("stays unknown when the outer of two split rooms follows a room that is gone", () => {
    const m = saved();
    const room = { id: "R1", kind: "room", version: 1, number: "R1", name: "", levelId: "L1", outline: at(0, 30, 25), areaSqM: 69.68 };
    const split = (...roomIds: string[]) => {
      const middle = patch(patch({ ...m, elements: { ...m.elements, R1: room as never } }, "101", { bounds: { kind: "rooms", roomIds } }), "102", { parentId: "101", bounds: { kind: "outline", outline: at(0, 30, 25) } });
      return { ...middle, elements: { ...middle.elements, "103": { ...middle.elements["102"], id: "103", number: "103", parentId: "102" } as never } };
    };
    for (const spec of [{}, { spaces: ["101"] }]) expect(exitOccupantsOf(split("R1", "R2"), spec)).toMatchObject({ status: "unknown", people: null, knownPeople: 50 });
    expect(exitOccupantsOf(split("R1"), { spaces: ["101"] })).toMatchObject({ status: "counted", people: 50 });
  });

  it("stays unknown when a space follows a room on another floor, split or not", () => {
    const m = saved();
    const room = { id: "R1", kind: "room", version: 1, number: "R1", name: "", levelId: "L1", partition: { level: "Level 2" }, outline: at(0, 30, 25), areaSqM: 69.68 };
    const follows = patch({ ...m, elements: { ...m.elements, R1: room as never } }, "101", { bounds: { kind: "rooms", roomIds: ["R1"] } });
    const split = patch(follows, "102", { parentId: "101", bounds: { kind: "outline", outline: at(0, 30, 25) } });
    for (const model of [follows, split]) {
      const got = exitOccupantsOf(model, { spaces: ["101"] });
      expect(got).toMatchObject({ status: "unknown", people: null });
      expect(row(got, "101")?.reason).toMatch(/different levels/);
    }
  });

  it("never counts a sub-room on another floor as covering the room it is in", () => {
    const m = saved();
    const whole = patch(m, "101", { bounds: { kind: "outline", outline: at(0, 30, 25) } });
    const inside = patch(whole, "102", { parentId: "101", bounds: { kind: "outline", outline: at(0, 30, 25) } });
    expect(exitOccupantsOf(inside, { spaces: ["101"] })).toMatchObject({ status: "counted", people: 50 });
    const level = inside.elements["L1" as never] as { readonly elevationMm: number };
    const above = { ...inside, elements: { ...inside.elements, UP: { ...level, id: "UP", name: "Up", elevationMm: level.elevationMm + 3000 } as never } };
    const got = exitOccupantsOf(patch(above, "102", { levelId: "UP" }), { spaces: ["101"] });
    expect(got).toMatchObject({ status: "unknown", people: null });
    expect(row(got, "101")?.reason).toBe("No sub-room covers this floor.");
  });
  it("follows a use from another library only to the built-in use it stands for, and says so", () => {
    const m = saved();
    const use = { libraryId: "firm:made-up", useId: "huddle", name: "Huddle rooms" };
    expect(row(exitOccupantsOf(patch(m, "101", { use })), "101")).toMatchObject({ people: null, reason: 'No occupant load factor is stored for "Huddle rooms".' });
    const linked = exitOccupantsOf(patch(m, "101", { use: { ...use, builtinUseId: "conference_meeting" } }));
    expect(row(linked, "101")?.people).toBe(60);
    expect(linked.notes).toEqual(['101: "Huddle rooms" is counted with the factor for "Conference and meeting rooms".']);
    // The same id in another library is another row, so the factor used is named there too.
    const sameId = exitOccupantsOf(patch(m, "101", { use: { ...use, useId: "conference_meeting", name: "Conference (firm)" } }));
    expect(sameId.notes).toEqual(['101: "Conference (firm)" is counted with the factor for "Conference and meeting rooms".']);
  });

  it("says when a space's walls no longer close around it", () => {
    const m = saved();
    const outline = at(0, 30, 30);
    const bounds = { kind: "bounded", levelId: "L1", seed: { x: 100, y: 100 }, outline, boundary: [] };
    expect(exitOccupantsOf(patch(m, "101", { bounds: { ...bounds, open: { near: { x: 0, y: 0 } } } }))).toMatchObject({ people: 120, notes: ["101: its walls no longer close around it, so this counts the last area saved."] });
    expect(exitOccupantsOf(patch(m, "101", { bounds })).notes).toEqual([]);
  });

  it("counts only what stands in the active phase", () => {
    const m = saved();
    const [phase] = organizationOf(m).phases;
    const gone = patch(m, "102", { phaseCreated: phase?.id, phaseDemolished: organizationOf(m).activePhaseId });
    expect(exitOccupantsOf(gone).rows.map((r) => r.spaceId)).toEqual(["101"]);
    expect(() => exitOccupantsOf(gone, { spaces: ["102"] })).toThrow(/isn't a space standing/);
  });

  it("gives every built-in use a count or a reason, never 0", () => {
    const m = saved();
    for (const use of BUILTIN_SPACE_USES) {
      const got = row(exitOccupantsOf(patch(m, "101", { use: { libraryId: "builtin:space-uses", useId: use.id, name: use.name } })), "101");
      expect(got?.people).toBe(use.occupantLoadFactor ? Math.ceil(900 / use.occupantLoadFactor.ft2PerOccupant) : null);
      expect(got?.reason === null).toBe(use.occupantLoadFactor !== undefined);
    }
  });
});

describe("a space that follows a room", () => {
  const mm = (w: number, d: number) => [[0, 0], [w, 0], [w, d], [0, d]].map(([x = 0, y = 0]) => ({ x: x * 304.8, y: y * 304.8 }));
  const following = (d: number, more: object = {}) => {
    const m = saved();
    const room = { id: "R1", kind: "room", version: 1, number: "R1", name: "", levelId: "L1", outline: mm(30, d), areaSqM: 69.68, ...more };
    const space = m.elements["101"];
    if (space?.kind !== "space") throw new Error("expected a space");
    return row(exitOccupantsOf({ ...m, elements: { ...m.elements, R1: room as never, "101": { ...space, bounds: { kind: "rooms", roomIds: ["R1"] } } as never } }), "101");
  };
  it("counts the area the room is drawn at, not the rounded one it stores", () => {
    // 30 × 25 ft is 750 ft², exactly 50 people at 15. 30 × 25.001 ft is 750.03, so a 51st. Both store 69.68 m².
    expect(following(25)).toMatchObject({ people: 50, areaFt2: 750 });
    expect(following(25.001)).toMatchObject({ people: 51, areaFt2: 750.03 });
  });
  it("doesn't count a deleted or an unmeasurable room, though it still stores an area", () => {
    expect(following(25, { deleted: true })).toMatchObject({ people: null, reason: "A room it follows is gone, so its area is incomplete." });
    expect(following(25, { outline: [] })).toMatchObject({ people: null, reason: expect.stringMatching(/^The rooms it follows can't be measured\./) });
  });
});
