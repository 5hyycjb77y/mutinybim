/**
 * @jest-environment node
 *
 * Services through fireblocked framing, connectors and fire blocking through
 * the live checks: the openings around pipes are reported once each, a stated
 * seal clears only its own, a rated wall is told apart, and a live check after
 * an edit says what a full one does.
 */
import { DEFAULT_SETTINGS, ELEMENTS_CORE_FEATURE, ELEMENTS_CREATE_FEATURE, executeCommand, GEOMETRY_SOLID_PROGRAM_2_FEATURE, KINDS_ADDON_OWNED_FEATURE, PARTS_PACK_VALUES_FEATURE, withUpgradePolicy, type Command, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { DEFAULT_LINT_CONFIG, LintEngine, lintEdit } from "@permitzip/bim-lint";
import { building, defineScript, routes, runScript, sliceModel, structural, units, type FireBlockingSpec, type ScriptContext } from "@permitzip/bim-script";
import { installFirstPartyAddOns } from "../src";

installFirstPartyAddOns();
const FEATURES = [ELEMENTS_CREATE_FEATURE, ELEMENTS_CORE_FEATURE, GEOMETRY_SOLID_PROGRAM_2_FEATURE, PARTS_PACK_VALUES_FEATURE, KINDS_ADDON_OWNED_FEATURE, "kinds:addon_shapes", "parts:unit_codes", "parts:long_text_values", "graph:determinations", "elements:ceilings"];
const { ft, in: inch } = units;
const apply = (model: ModelState, cmds: readonly Command[]): ModelState => withUpgradePolicy(() => true, () => cmds.reduce((cur, cmd) => {
  const res = executeCommand(cur, cmd);
  if (!res.ok) throw new Error(`Command ${cmd.type} failed: ${res.error.message}`);
  return { ...res.model, revision: (cur.revision + 1) as Revision };
}, model));
async function run(model: ModelState, body: (ctx: ScriptContext) => void): Promise<ModelState> {
  const script = defineScript({ kind: "layout", parameters: {}, reads: { all: true }, run: body });
  const output = await withUpgradePolicy(() => true, () => runScript(script, { slice: sliceModel(model, script.manifest.reads, [], FEATURES), values: {}, scriptHash: "sha256:fb-live" }));
  if (output.kind !== "edits") throw new Error(JSON.stringify(output).slice(0, 400));
  return apply(model, output.batches);
}
const SERVICES = "struct.fire_blocking_services";
const OURS = [SERVICES, "struct.fire_blocking_inputs", "struct.fire_blocking_review", "struct.wood_connector_check", "struct.wood_connector_review"];
const config = { ...DEFAULT_LINT_CONFIG, scope_radius_ft: 1 };
const found = (m: ModelState, rules: readonly string[] = OURS) => { const e = new LintEngine(); e.build(m, []); return e.check({ config }).filter((f) => rules.includes(f.rule)); };
const texts = (m: ModelState) => found(m).map((f) => `${f.rule}: ${f.message}`).sort();
const from = (source: string) => ({ source });
const at = (x: number, y: number) => ({ x: ft(x), y: ft(y) });

const ids: Record<string, string> = {};
const fire = (ctx: ScriptContext, over: Partial<FireBlockingSpec> = {}, id?: string) => structural.fireBlocking(ctx, {
  framing: [ids.wall!, ids.floor!], dwelling: { kind: "one_family", ...from("test") }, material: { kind: "lumber_2x", ...from("test") }, amendments: { text: "none", ...from("test") }, ...over, ...(id ? { id } : {}),
});
const hanger = (lb: number) => ({ origin: "engineer" as const, basis: "asd" as const, source: "test capacity", model: "Test hanger", use: ["joist_hanger" as const], capacities: [{ direction: "down" as const, lb, duration: 1 }], fasteners: [{ into: "header", type: "10d", count: 8 }], drawn: [2, 1.6, 7] as [number, number, number] });
const link = (ctx: ScriptContext, lb: number, id?: string) => structural.connectors(ctx, {
  scope: { gravityTransfer: ids.gt!, duration: { floor_live: 1, roof_live: 1.25, snow: 1.15, lateral: 1.6, source: "NDS Table 2.3.2" } }, library: { H: hanger(lb) },
  connections: [{ id: "C1", at: { framing: ids.floor!, members: ids.header!.split(","), end: "both" }, product: "H" }], ...(id ? { id } : {}),
});
let house: ModelState;
beforeAll(async () => {
  house = await run({ modelId: "fb", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS }, (ctx) => {
    const l1 = building.level(ctx, { name: "L1", elevation: ft(0) });
    const l2 = building.level(ctx, { name: "L2", elevation: ft(9) });
    const wall = (y: number) => building.wall(ctx, { level: l1, from: at(0, y), to: at(16, y), thickness: inch(5.5), height: inch(98) });
    const [south, north] = [wall(0), wall(12)];
    const deck = building.floor(ctx, { level: l2, thickness: inch(0.75), points: [at(0, 0), at(16, 0), at(16, 12), at(0, 12)], holes: [[at(6, 4), at(9, 4), at(9, 8), at(6, 8)]] });
    ids.south = south; ids.l1 = l1; ids.l2 = l2;
    ids.wall = structural.frameWall(ctx, { wall: south, studSize: "2x6", studSpacing: inch(16), topPlates: 2, bearing: "bearing" });
    ids.floor = structural.frameFloor(ctx, { floor: deck, joistSize: "2x10", spacing: inch(16), direction: 90, supports: [south, north], headerPlies: 2, trimmerPlies: 2 });
    ids.gt = structural.gravityTransfer(ctx, { framing: [ids.floor], floorLoads: { dead: { psf: 10, source: "test" }, live: { psf: 40, source: "test" } } });
    ids.fb = fire(ctx);
  });
  house = apply(house, [["asce7", "ASCE 7", "2022"], ["irc", "IRC", "2021"]].map(([key, instrument, edition]) => ({
    type: "record_determination", determinationId: `det-${key}`, subject: { kind: "model" }, key: `code_of_record.structural.${key}`, title: instrument, value: `${instrument} ${edition}`,
    inputs: [{ key: "instrument", value: instrument }, { key: "edition", value: edition }, { key: "source_reference", value: "test record" }], reasoning: "t", decidedBy: "t", decidedAt: "2026-12-25T00:00:00Z", edition, confidence: "high",
  } as Command)));
}, 60_000);
const pipe = (ctx: ScriptContext, name: string, x: number, y = 0) => routes.along(ctx, {
  level: ids.l1!, domain: "pipe", size: routes.pipe(inch(1), "copper"), system: { id: `dcw-${name}`, kind: "domestic_cold_water", name }, height: ft(4), points: [{ ...at(x, y), height: ft(4) }, { ...at(x, y), height: ft(12) }],
}).segment(1);

describe("services through fireblocked framing", () => {
  it("reports a pipe through a block behind a stated soffit, and moves neither", async () => {
    // A soffit 6 ft up the south wall. The pipe runs from 4 ft up to 8 ft, inside the stud spaces: through the block and no plate.
    const soffit = (ctx: ScriptContext) => fire(ctx, {
      spaces: [{ kind: "soffit", id: "K1", level: ids.l1!, what: "soffit", outline: [at(1, 0.23), at(5, 0.23), at(5, 2), at(1, 2)], underside: ft(6), source: "test" }],
      decisions: [{ at: `${ids.wall}/soffit:K1/underside`, do: "block", source: "test" }],
    }, ids.fb);
    let riser = "";
    const piped = await run(house, (ctx) => {
      riser = routes.along(ctx, { level: ids.l1!, domain: "pipe", size: routes.pipe(inch(1), "copper"), system: { id: "dcw-s", kind: "domestic_cold_water", name: "s" }, height: ft(4), points: [{ ...at(2.6, 0), height: ft(4) }, { ...at(2.6, 0), height: ft(7.5) }] }).segment(1);
    });
    expect(found(piped, [SERVICES])).toEqual([]);
    const m = await run(piped, (ctx) => { soffit(ctx); });
    const hits = found(m, [SERVICES]);
    expect(hits.map((f) => f.message)).toEqual([expect.stringMatching(/a fire block in a stud wall/)]);
    expect(hits[0]?.elementIds).toContain(riser);
    // The block's own solid is in the shared clash check: that rule leaves the pair to this one.
    const e = new LintEngine();
    e.build(m, []);
    const pair = (over: Partial<typeof config>) => e.check({ config: { ...config, ...over } }).filter((f) => f.rule === "clash-hard" && f.elementIds.includes(ids.fb as never) && f.elementIds.includes(riser as never));
    expect(pair({})).toEqual([]);
    expect(pair({ disabled_rules: [SERVICES] })).toHaveLength(1);
    expect(m.elements[riser]).toEqual(piped.elements[riser]);
  });
  it("reports each pipe once for each thing it passes through, and a stated seal clears only its own", async () => {
    expect(found(house)).toEqual([]);
    const pipes: string[] = [];
    // Two alike pipes in different stud spaces, and one up through the stair hole, clear of the deck.
    const m = await run(house, (ctx) => { pipes.push(pipe(ctx, "a", 2.6), pipe(ctx, "b", 10.6), pipe(ctx, "c", 7.5, 6)); });
    const all = found(m);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every((f) => f.rule === SERVICES && f.severity === "warning")).toBe(true);
    const of = (id: string, list = all) => list.filter((f) => f.elementIds.includes(id));
    expect(of(pipes[0]!)).toHaveLength(2);
    expect(of(pipes[0]!).map((f) => /top plate|framed floor/.exec(f.message)?.[0]).sort()).toEqual(["framed floor", "top plate"]);
    expect(of(pipes[1]!)).toHaveLength(2);
    expect(of(pipes[2]!)).toHaveLength(0);
    expect(new Set(all.map((f) => f.id)).size).toBe(all.length);
    const sealed = await run(m, (ctx) => { fire(ctx, { decisions: [{ at: `service:${pipes[0]!}`, do: "noted", note: "fire caulk at each plate", source: "detail 3/P-501" }] }, ids.fb); });
    expect([of(pipes[0]!, found(sealed)).length, of(pipes[1]!, found(sealed)).length]).toEqual([0, 2]);
    // Nothing of the other trade moved.
    for (const p of pipes) expect(sealed.elements[p]).toEqual(m.elements[p]);
  });
  it("calls for a listed firestop, not fireblocking, in a rated wall", async () => {
    let id = "";
    const m = await run(house, (ctx) => { id = pipe(ctx, "a", 2.6); ctx.edit({ type: "set_element_values", elementIds: [ids.south!], values: { "arch.fire_resistance": "1 HR" } }); });
    const wall = found(m).find((f) => f.elementIds.includes(id) && f.message.includes("plate"))!;
    expect(wall.message).toMatch(/top plate of a stud wall, rated 1 HR: it needs a listed penetration firestop, not fireblocking$/);
  });
});

describe("services through the lining under a stair, a rated wall and a chimney's clearance", () => {
  it("reports a pipe through the lining and one through a block between stringers, and moves neither", async () => {
    let stair = ""; let side = "";
    const closet = await run(house, (ctx) => {
      stair = building.stair(ctx, { level: ids.l1!, from: at(1, 9), to: at(14.75, 9), width: ft(3) });
      side = building.wall(ctx, { level: ids.l1!, from: at(8, 7.3125), to: at(14.75, 7.3125), thickness: inch(4.5), height: ft(8) });
      building.door(ctx, { wall: side, along: ft(5), width: ft(2), height: ft(4), mark: "U1" });
    });
    const along = (ctx: ScriptContext, name: string, points: [number, number, number][]) => routes.along(ctx, {
      level: ids.l1!, domain: "pipe", size: routes.pipe(inch(1), "copper"), system: { id: `dcw-${name}`, kind: "domestic_cold_water", name }, height: ft(1), points: points.map(([x, y, z]) => ({ ...at(x, y), height: ft(z) })),
    }).segment(1);
    const pipes: string[] = [];
    const piped = await run(closet, (ctx) => {
      // Through the closet's wall 1 ft up; down through the stair over the closet; along the floor under the first tread; and clear of all of it.
      pipes.push(along(ctx, "wall", [[11, 6, 1], [11, 8, 1]]), along(ctx, "soffit", [[12, 9, 2], [12, 9, 8.8]]), along(ctx, "foot", [[1.06, 8, 0.25], [1.06, 9, 0.25]]), along(ctx, "clear", [[11, 5, 1], [11, 6, 1]]));
    });
    const m = await run(piped, (ctx) => { fire(ctx, { spaces: [
      { kind: "stringers", stair, count: 3, size: "2x12", underside: "closed", source: "test" },
      { kind: "under_stair", stair, space: "accessed", linings: [{ covers: ["walls", "underside"], material: "gypsum_board", thicknessIn: 0.5, side: "enclosed", source: "test" }], source: "test" },
    ] }, ids.fb); });
    const of = (id: string) => found(m, [SERVICES]).filter((f) => f.elementIds.includes(id)).map((f) => /lining under a stair|block between stair stringers/.exec(f.message)?.[0]);
    expect(of(pipes[0]!)).toEqual(["lining under a stair"]);
    expect(of(pipes[1]!)).toEqual(["lining under a stair"]);
    expect(of(pipes[2]!)).toContain("block between stair stringers");
    expect(of(pipes[3]!)).toEqual([]);
    for (const p of pipes) expect(m.elements[p]).toEqual(piped.elements[p]);
  });
  it("lets only a listing that fits settle a pipe through a rated wall, never a note", async () => {
    let id = "";
    const m = await run(house, (ctx) => { id = pipe(ctx, "a", 2.6); ctx.edit({ type: "set_element_values", elementIds: [ids.south!], values: { "arch.fire_resistance": "1 HR" } }); });
    const plate = async (over: Partial<FireBlockingSpec>) => found(await run(m, (ctx) => { fire(ctx, over, ids.fb); }), [SERVICES]).filter((f) => f.elementIds.includes(id) && f.message.includes("plate")).map((f) => f.message);
    expect(await plate({ decisions: [{ at: `service:${id}`, do: "noted", note: "fire caulk", source: "test" }] })).toEqual([expect.stringMatching(/listed penetration firestop, not fireblocking$/)]);
    const listed = { id: "F1", kind: "penetration" as const, covers: [id], design: "TEST 001", document: "test listing", standard: "UL 1479" as const, hours: 1, permits: { host: "wall" as const, constructions: ["2x6 studs, gypsum board"], penetrant: { what: "copper pipe", maxIn: 2, materials: ["copper"] }, annularIn: { min: 0, max: 0.5 }, insulationIn: { min: 0, max: 0 }, sleeve: "either" as const }, built: { construction: "2x6 studs, gypsum board" }, builtAnnularIn: 0.25, limits: "test limits", matched: { text: "compared", source: "test" }, source: "test" };
    expect(await plate({ assemblies: [listed] })).toEqual([]);
    expect(await plate({ assemblies: [{ ...listed, permits: { ...listed.permits, penetrant: { what: "copper pipe", maxIn: 0.5 } } }] })).toEqual([expect.stringMatching(/assembly F1 doesn't settle it: it allows 0.5"/)]);
    // The material and the insulation are the model's own: a copper pipe with no wrap.
    expect(await plate({ assemblies: [{ ...listed, id: "F2", permits: { ...listed.permits, penetrant: { ...listed.permits.penetrant, materials: ["pvc"] } } }] })).toEqual([expect.stringMatching(/F2 doesn't settle it: it is listed for pvc, not copper/)]);
    expect(await plate({ assemblies: [{ ...listed, id: "F3", permits: { ...listed.permits, insulationIn: { min: 1, max: 2 } } }] })).toEqual([expect.stringMatching(/F3 doesn't settle it: it is listed with insulation of 1"/)]);
    expect(await plate({ assemblies: [{ ...listed, id: "F4", permits: { ...listed.permits, hostThicknessMinIn: 6 } }] })).toEqual([expect.stringMatching(/F4 doesn't settle it: it takes a wall of 6"/)]);
    // Past its last day, by the day the set is issued for.
    expect(await plate({ asOf: "2027-01-02", assemblies: [{ ...listed, id: "F5", expires: "2026-12-31" }] })).toEqual([expect.stringMatching(/F5 doesn't settle it: its listing ran out on 2026-12-31/)]);
    expect(await plate({ asOf: "2026-12-31", assemblies: [{ ...listed, id: "F6", expires: "2026-12-31" }] })).toEqual([]);
  });
  it("reads a wall's stored hours, its type's and its text alike, and a note settles none of them", async () => {
    let id = "";
    const piped = await run(house, (ctx) => { id = pipe(ctx, "a", 2.6); });
    const noted = await run(piped, (ctx) => { fire(ctx, { decisions: [{ at: `service:${id}`, do: "noted", note: "fire caulk", source: "test" }] }, ids.fb); });
    const plate = (m: ModelState) => found(m, [SERVICES]).filter((f) => f.elementIds.includes(id) && f.message.includes("plate")).map((f) => /rated (.+): it needs a listed penetration firestop/.exec(f.message)?.[1]);
    const wall = (values: Record<string, unknown>, m = noted) => apply(m, [{ type: "set_element_values", elementIds: [ids.south!], values } as Command]);
    expect(plate(noted)).toEqual([]);
    expect(plate(wall({ "arch.fire_resistance": 1 }))).toEqual(["1-hour"]);
    expect(plate(wall({ "arch.fire_resistance": 0.75 }))).toEqual(["45-minute"]);
    expect(plate(wall({ "arch.fire_resistance": "0.75 hr" }))).toEqual(["0.75 hr"]);
    expect(plate(wall({ "arch.fire_rating": "1-1/2 hr" }))).toEqual(["1.5-hour"]);
    for (const none of [0, "0 hr", "NR"]) expect(plate(wall({ "arch.fire_resistance": none }))).toEqual([]);
    // Text that gives no hours is shown as written and marked, in either field. It never passes for an unrated wall.
    // The message is cut at 160 characters, so only its start is matched.
    const shown = (m: ModelState) => found(m, [SERVICES]).filter((f) => f.elementIds.includes(id) && f.message.includes("plate")).map((f) => /rated (.+): it needs a listed/.exec(f.message)?.[1]);
    for (const field of ["arch.fire_resistance", "arch.fire_rating"]) {
      for (const unread of ["two hours 30 minutes", "2\u20111/2 hr", "1 hr/2 hr", "2/2 hr", "0.75 hr walls, 1 hr shaft", "NR walls, 2 hr shaft", "2/2", "3/2", "2/3", "1/2", "1-1/2", "90"]) expect([field, shown(wall({ [field]: unread }))]).toEqual([field, [`${unread} (not read)`]]);
      for (const none of ["NR", "None", "Not rated", "N/A", "0 hr", "N.R.", "N.A.", "No rating", "Not required", "Not applicable", "0 (none)", "0 hr (none)", "\u2013", "\u2014"]) expect([field, none, plate(wall({ [field]: none }))]).toEqual([field, none, []]);
    }
    expect(plate(wall({ "arch.fire_resistance": "0.5" }))).toEqual(["0.5 (not read)"]);
    // A bare whole or decimal number is hours in the fire rating field, as Architecture reads it.
    for (const [bare, said] of [["2", "2-hour"], ["1.5", "1.5-hour"]]) expect(plate(wall({ "arch.fire_rating": bare }))).toEqual([said]);
    // The hours come from the wall's type when it has none of its own.
    const typed = apply(noted, [
      { type: "create_element_type", typeId: "wt-rated", name: "Rated wall", forKinds: ["wall"], values: { "arch.fire_resistance": 1 } } as Command,
      { type: "set_element_type", elementIds: [ids.south!], typeId: "wt-rated" } as Command,
    ]);
    expect(plate(typed)).toEqual(["1-hour"]);
    const typedText = (values: Record<string, unknown>) => apply(typed, [{ type: "set_element_values", elementIds: ["wt-rated"], values: { "arch.fire_resistance": null, ...values } } as unknown as Command]);
    expect(plate(typedText({ "arch.fire_rating": "2-hour shaft enclosure" }))).toEqual(["2-hour shaft enclosure"]);
    expect(plate(typedText({ "arch.fire_resistance": "1 HR" }))).toEqual(["1 HR"]);
    expect(plate(typedText({ "arch.fire_resistance": "NR" }))).toEqual([]);
    for (const unread of ["2/2", "2/3", "3/2"]) expect(shown(typedText({ "arch.fire_rating": unread }))).toEqual([`${unread} (not read)`]);
    // Both fields written in one place and different: neither is taken. The same time in both is one rating.
    const both = (a: string, b: string) => ({ "arch.fire_resistance": a, "arch.fire_rating": b });
    for (const put of [wall, typedText]) {
      expect(shown(put(both("2 hr", "1 hr")))).toEqual(["2 hr or 1-hour (not read)"]);
      expect(shown(put(both("1 hr", "2 hr")))).toEqual(["1 hr or 2-hour (not read)"]);
      expect(shown(put(both("1 hr", "two hours")))).toEqual(["1 hr or two hours (not read)"]);
      expect(plate(put(both("1 hr", "60 min")))).toEqual(["1 hr"]);
      expect(plate(put(both("1 hr", "NR")))).toEqual(["1 hr"]);
    }
    // The wall's own text, in either field, goes before its type's text. Stored hours on either win over text.
    expect(plate(wall({ "arch.fire_rating": "1 hr" }, typedText({ "arch.fire_resistance": "2 hr" })))).toEqual(["1-hour"]);
    expect(plate(wall({ "arch.fire_resistance": "1 hr" }, typedText({ "arch.fire_rating": "2 hr" })))).toEqual(["1 hr"]);
    // A listing is held to the stored hours.
    const listed = { id: "F1", kind: "penetration" as const, covers: [id], design: "TEST 001", document: "test listing", standard: "UL 1479" as const, hours: 2, permits: { host: "wall" as const, constructions: ["2x6 studs"], penetrant: { what: "copper pipe", maxIn: 2, materials: ["copper"] }, annularIn: { min: 0, max: 0.5 }, insulationIn: { min: 0, max: 0 }, sleeve: "either" as const }, built: { construction: "2x6 studs" }, builtAnnularIn: 0.25, limits: "test limits", matched: { text: "compared", source: "test" }, source: "test" };
    const withListing = await run(piped, (ctx) => { fire(ctx, { assemblies: [listed] }, ids.fb); });
    expect(plate(wall({ "arch.fire_resistance": 2 }, withListing))).toEqual([]);
    const short = found(wall({ "arch.fire_resistance": 2.5 }, withListing), [SERVICES]).find((f) => f.message.includes("plate"));
    expect(short?.message).toMatch(/rated 2.5-hour: assembly F1 doesn't settle it: it is listed for 2 h and 2.5 h/);
    // So is one whose text can't be read, in either field: no listing settles it.
    for (const field of ["arch.fire_resistance", "arch.fire_rating"]) for (const unread of ["two hours 30 minutes", "2\u20111/2 hr", "1 hr/2 hr", "2/2 hr"]) {
      const said = found(wall({ [field]: unread }, withListing), [SERVICES]).find((f) => f.message.includes("plate"))?.message;
      expect(said).toContain(`rated ${unread} (not read): assembly F1 doesn't settle it`);
    }
    // Nor for text with no unit that could be two ratings; and an ordinary note is settled by a listing for its hours.
    for (const unread of ["2/2", "3/2", "2/3"]) expect(found(wall({ "arch.fire_rating": unread }, withListing), [SERVICES]).find((f) => f.message.includes("plate"))?.message).toContain(`rated ${unread} (not read): assembly F1 doesn't settle it`);
    for (const field of ["arch.fire_resistance", "arch.fire_rating"]) for (const note of ["2 HR SMOKE BARRIER", "2 HR TYP."]) expect([note, plate(wall({ [field]: note }, withListing)), shown(wall({ [field]: note }))]).toEqual([note, [], [note]]);
    // An edit to the wall's hours, or its type's, says what a full check does.
    const retyped = apply(typed, [{ type: "set_element_values", elementIds: ["wt-rated"], values: { "arch.fire_resistance": 0 } } as unknown as Command]);
    for (const [before, after, changed] of [[noted, wall({ "arch.fire_resistance": 1 }), ids.south!], [typed, retyped, "wt-rated"], [retyped, typed, "wt-rated"]] as const) {
      const engine = new LintEngine();
      engine.build(before, []);
      const block = lintEdit(engine, { before, after, changedIds: [changed], options: { config }, budgetMs: 60_000 });
      expect([block.new.filter((f) => f.rule === SERVICES).length, block.resolved.filter((x) => x.includes(SERVICES)).length]).toEqual([plate(after).length, plate(before).length]);
    }
  });
  it("tells a rated floor apart too, and takes a listing for a floor, not one for a wall", async () => {
    let id = "";
    const m = await run(house, (ctx) => { id = pipe(ctx, "a", 2.6); });
    const slab = Object.values(m.elements).find((e) => e.kind === "slab")!;
    const rated = apply(m, [{ type: "set_element_values", elementIds: [slab.id], values: { "arch.fire_resistance": "1 HR" } } as Command]);
    const floor = async (over: Partial<FireBlockingSpec>) => found(await run(rated, (ctx) => { fire(ctx, over, ids.fb); }), [SERVICES]).filter((f) => f.elementIds.includes(id) && f.message.includes("framed floor")).map((f) => f.message);
    expect(await floor({ decisions: [{ at: `service:${id}`, do: "noted", note: "fire caulk", source: "test" }] })).toEqual([expect.stringMatching(/rated 1 HR: it needs a listed penetration firestop/)]);
    const listed = { id: "F1", kind: "penetration" as const, covers: [id], design: "TEST 001", document: "test listing", standard: "UL 1479" as const, hours: 1, permits: { host: "wall" as "wall" | "floor", constructions: ["wood joists"], penetrant: { what: "copper pipe", maxIn: 2, materials: ["copper"] }, annularIn: { min: 0, max: 0.5 }, insulationIn: { min: 0, max: 0 }, sleeve: "either" as const }, built: { construction: "wood joists" }, builtAnnularIn: 0.25, limits: "test limits", matched: { text: "compared", source: "test" }, source: "test" };
    expect(await floor({ assemblies: [listed] })).toEqual([expect.stringMatching(/listed for a wall, not a floor/)]);
    expect(await floor({ assemblies: [{ ...listed, permits: { ...listed.permits, host: "floor" } }] })).toEqual([]);
  });
  it("asks about a duct or pipe inside a chimney's clearance", async () => {
    let id = "";
    const chimney = (clear: number): Partial<FireBlockingSpec> => ({ spaces: [{ kind: "chimney", id: "CH", level: ids.l1!, build: "masonry", stands: "interior", outline: [at(7, 5.5), at(8, 5.5), at(8, 6.5), at(7, 6.5)], top: ft(17), source: "test", listing: { text: "listed lining", clearanceIn: clear, source: "test" }, closure: { material: "sheet steel", noncombustible: true, fastened: true, support: "metal_strips", source: "test" } }] });
    const m = await run(house, (ctx) => { id = pipe(ctx, "c", 8.2, 6); });
    const near = async (clear: number) => found(await run(m, (ctx) => { fire(ctx, chimney(clear), ids.fb); }), [SERVICES]).filter((f) => f.elementIds.includes(id)).map((f) => f.message);
    expect(await near(1)).toEqual([]);
    expect(await near(4)).toEqual([expect.stringMatching(/stands inside the clearance round chimney CH/)]);
  });
});

describe("the live checks", () => {
  it("say after an edit what a full check does", async () => {
    let cn = ""; let cl = "";
    const linked = await run(house, (ctx) => {
      ids.header = "";
      const set = structural.connectors(ctx, { scope: { gravityTransfer: ids.gt!, duration: { floor_live: 1, roof_live: 1.25, snow: 1.15, lateral: 1.6, source: "NDS Table 2.3.2" } }, library: { H: hanger(5000) }, connections: [] });
      ids.header = [...new Set(structural.connectorPoints(ctx, set, { hung: true }).filter((p) => p.widthIn === 3).map((p) => p.key))].join(",");
      cn = link(ctx, 5000, set);
    });
    // The hung tails have none chosen, and this house stands on no footing: both said, neither an error.
    expect(found(linked).map((f) => [f.rule, f.severity])).toEqual([["struct.wood_connector_review", "warning"], ["struct.wood_connector_review", "warning"]]);
    const weak = await run(linked, (ctx) => { link(ctx, 20, cn); });
    expect(found(weak).some((f) => f.rule === "struct.wood_connector_check" && f.severity === "error")).toBe(true);
    const heavy = await run(weak, (ctx) => { structural.gravityTransfer(ctx, { id: ids.gt!, framing: [ids.floor!], floorLoads: { dead: { psf: 10, source: "test" }, live: { psf: 100, source: "test" } } }); });
    const none = apply(linked, [{ type: "delete_elements", ids: ["det-irc"], policy: "disconnect" } as Command]);
    expect(found(none).filter((f) => f.severity === "error").map((f) => f.rule)).toEqual(["struct.fire_blocking_inputs"]);
    const low = await run(linked, (ctx) => { cl = building.ceiling(ctx, { level: ids.l1!, outline: [at(0, 0), at(16, 0), at(16, 12), at(0, 12)], height: inch(84) }); });
    expect(found(low).map((f) => f.rule)).toContain("struct.fire_blocking_review");
    const nail = await run(linked, (ctx) => { structural.connectors(ctx, { id: cn, scope: { gravityTransfer: ids.gt!, duration: { floor_live: 1, roof_live: 1.25, snow: 1.15, lateral: 1.6, source: "NDS Table 2.3.2" } }, library: { H: { ...hanger(5000), fasteners: [] } }, connections: [{ id: "C1", at: { framing: ids.floor!, members: ids.header!.split(","), end: "both" }, product: "H" }] }); });
    expect(texts(nail)).not.toEqual(texts(linked));
    for (const [before, after, changed] of [[linked, weak, cn], [weak, heavy, ids.gt!], [linked, none, "det-irc"], [none, linked, "det-irc"], [linked, low, cl], [low, linked, cl], [linked, nail, cn]] as const) {
      const engine = new LintEngine();
      engine.build(before, []);
      const block = lintEdit(engine, { before, after, changedIds: [changed], options: { config }, budgetMs: 60_000 });
      const [was, now] = [texts(before), texts(after)];
      expect(block.new.filter((f) => OURS.includes(f.rule)).map((f) => `${f.rule}: ${f.msg}`).sort()).toEqual(now.filter((x) => !was.includes(x)));
      expect(block.resolved.filter((id) => OURS.some((r) => id.includes(r)))).toHaveLength(was.filter((x) => !now.includes(x)).length);
    }
  });
});
