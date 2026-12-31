// SPDX-License-Identifier: Apache-2.0
/**
 * @jest-environment node
 *
 * A building's roof handed to the site's storm pipes, on made-up models. By hand: 400 m² of roof at a runoff
 * factor of 1.0 and 4.0 in/h is 400 × 4 × 0.0254 / 3600 = 0.011289 m³/s, or 0.399 cfs.
 *
 * Plumbing and Civil don't import each other, so only a model with both add-ons on can show this.
 */
import { builtinPartType, HANDOFF_FROM_SYSTEM_KEY, HANDOFF_TARGET_ID_KEY, HANDOFF_TO_SYSTEM_KEY, type ModelState } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { to } from "@permitzip/bim-units";
import { buildSwmmInp, CIVIL_FIELD_PROVIDER, CIVIL_PARAM, CIVIL_STORM_HYDRAULICS_READ, CIVIL_STORM_NETWORK_READ, ROOF_LEADER_TIE_IN_TYPE, solveStormHydraulics, solveStormNetwork } from "@permitzip/bim-pack-civil";
import { commit, FT, segmentOf, syntheticSiteModel } from "../../bim-pack-civil/__tests__/fixtures/synthetic-site";

beforeAll(() => installFirstPartyAddOns());

const RD = "builtin:plumbing-roof-drain@1";
const ORD = "builtin:plumbing-overflow-roof-drain@1";
const SQFT_400_M2 = 400 / 0.09290304;
const ROOF_CFS = 0.3987;
const pt = (x: number, y: number) => ({ x: x * FT, y: y * FT });
const pvc = { shape: "pipe", nominalMm: 101.6, material: "pvc" };

/** The civil add-on's made-up site at 4 in/h, with every first-party add-on on. */
const site = (): ModelState => ({ ...syntheticSiteModel("roof-site"), modelId: "roof-site-all" });

function drain(m: ModelState, id: string, x: number, y: number, sqft?: number, typeId = RD): ModelState {
  const partType = m.elements[typeId] ? undefined : builtinPartType(typeId)?.definition;
  return commit(m, { type: "place_part", partId: id, typeId, ...(partType ? { partType } : {}), levelId: "lvl-site", position: pt(x, y), offsetMm: 20 * FT, mark: id, ...(sqft === undefined ? {} : { values: { roof_area_sqft: sqft } }) });
}
/** Straight down from a drain to an open foot. The pipe is `<id>-s1`. */
const leader = (m: ModelState, id: string, from: string, x: number, y: number, system = "roof"): ModelState =>
  commit(m, { type: "route_run", idPrefix: id, levelId: "lvl-site", domain: "pipe", size: pvc, elevationMm: 16 * FT, system: { id: system, kind: "storm", name: system }, from: { kind: "part", partId: from, connectorId: "out" }, points: [{ ...pt(x, y), elevationMm: 16 * FT }, { ...pt(x, y), elevationMm: FT }] });
/** What `civil.joinRoofLeader` writes on a leader's last pipe. */
const join = (m: ModelState, id: string, target: string, more: Record<string, unknown> = {}): ModelState =>
  commit(m, { type: "set_element_values", elementIds: [id], values: { [HANDOFF_TARGET_ID_KEY]: target, [HANDOFF_FROM_SYSTEM_KEY]: "storm", [HANDOFF_TO_SYSTEM_KEY]: "civil.storm", ...more } });
/** The same join, by a link. */
const withLink = (m: ModelState): ModelState => ({ ...m, elements: { ...m.elements, lnk: { id: "lnk", kind: "service_link", version: 1, trade: "plumbing", role: "branch", source: { elementId: "RL-s1", port: "end", positions: [] }, members: [{ elementId: "MH1", connector: "in_n" }] } } }) as unknown as ModelState;
const C1 = { [CIVIL_PARAM.runoffCoefficient]: 1 };

/** One 400 m² roof on one drain, its leader beside the site's manhole MH1. */
const oneRoof = (sqft: number | null = SQFT_400_M2) => leader(drain(site(), "RD-1", 200, -40, sqft ?? undefined), "RL", "RD-1", 200, -40);

/** The same leader with a second drain on a branch, `B-s1` at its drain. */
function twoDrains(sqft?: number): ModelState {
  const m = drain(oneRoof(), "RD-2", 215, -40, sqft);
  return commit(m, { type: "route_run", idPrefix: "B", levelId: "lvl-site", domain: "pipe", size: pvc, elevationMm: 14 * FT, slopeInPerFt: 0.25, system: { id: "roof", kind: "storm", name: "roof" }, from: { kind: "part", partId: "RD-2", connectorId: "out" }, points: [{ ...pt(215, -40), elevationMm: 14 * FT }, pt(200, -40)], to: { kind: "run_branch", segmentId: "RL-s1" } });
}

function net(m: ModelState) {
  const s = solveStormNetwork(m.elements);
  const total = (id: string) => (s.totalRunoff.has(id) ? to(s.totalRunoff.get(id)!, "cfs") : null);
  const flow = (prefix: string) => {
    const q = s.pipes.find((p) => p.id === segmentOf(m, prefix))?.flow;
    return q === null || q === undefined ? null : to(q, "cfs");
  };
  return { s, total, flow, leaders: s.roofLeaders, problems: s.problems };
}
const before = () => net(site());

describe("a roof leader handed to the site's storm network", () => {
  it("adds about 0.40 cfs for 400 m² at 1.0 and 4 in/h, to the pipe below and nowhere above", () => {
    const was = before();
    const now = net(join(oneRoof(), "RL-s1", "MH1", C1));
    expect(now.total("MH1")! - was.total("MH1")!).toBeCloseTo(ROOF_CFS, 3);
    expect(now.flow("P103")! - was.flow("P103")!).toBeCloseTo(ROOF_CFS, 3);
    expect(now.flow("P101")).toBe(was.flow("P101"));
    expect(now.flow("P102")).toBe(was.flow("P102"));
    expect(now.leaders).toMatchObject([{ id: "RL-s1", c: 1, drainsTo: "MH1", drainIds: ["RD-1"], alsoDrawnAs: [] }]);
    expect(now.problems).toEqual([]);
  });

  // The control: it passes without the change too.
  it("stays quiet on a site with no leader, and on a leader joined to nothing", () => {
    const [was, now] = [before(), net(oneRoof())];
    expect(was.total("OF1")).toBeCloseTo(4.5012, 3);
    expect(was.problems).toEqual([]);
    expect(now.problems).toEqual([]);
    expect([...now.s.totalRunoff]).toEqual([...was.s.totalRunoff]);
    expect(now.leaders ?? []).toEqual([]);
  });

  it("follows the area on the drain, and takes no notice of the building's own rainfall", () => {
    const m = join(oneRoof(), "RL-s1", "MH1", C1);
    const was = before().total("MH1")!;
    const doubled = commit(m, { type: "set_parameters", id: "RD-1", scope: "instance", values: { roof_area_sqft: 2 * SQFT_400_M2 } });
    expect(net(doubled).total("MH1")! - was).toBeCloseTo(2 * ROOF_CFS, 3);
    const wetter = commit(m, { type: "set_system_design", systemId: "roof", design: { pipe: { rainfallInPerHr: 9 } } });
    expect(net(wetter).total("MH1")! - was).toBeCloseTo(ROOF_CFS, 3);
  });

  it("uses the pack's 0.95 for a roof when no factor is typed, as a drawn roof does", () => {
    const now = net(join(oneRoof(), "RL-s1", "MH1"));
    expect(now.leaders[0]).toMatchObject({ c: 0.95, cFrom: "surface" });
    expect(now.total("MH1")! - before().total("MH1")!).toBeCloseTo(0.95 * ROOF_CFS, 3);
  });

  it("lands on a pipe's upper end when the leader is joined to a pipe", () => {
    const m = oneRoof();
    const now = net(join(m, "RL-s1", segmentOf(m, "P101"), C1));
    expect(now.leaders[0]?.drainsTo).toBe("I1");
    expect(now.flow("P101")! - before().flow("P101")!).toBeCloseTo(ROOF_CFS, 3);
    // It is piped in below the grate, so the grate isn't charged with it.
    expect(now.s.surfaceRunoff.get("I1")).toBe(before().s.surfaceRunoff.get("I1"));
  });

  it("carries the area into the HEC-22 rows and the SWMM file", () => {
    const m = join(oneRoof(), "RL-s1", "MH1", C1);
    const row = (model: ModelState) => solveStormHydraulics(model.elements).pipeCapacity.find((r) => r.from === "MH1")!;
    expect(row(m).incAc).toBeCloseTo(400 / 4046.856, 4);
    expect(row(m).totalAc - row(site()).totalAc).toBeCloseTo(400 / 4046.856, 4);
    expect(buildSwmmInp(solveStormHydraulics(m.elements))).toMatch(/\nRL-s1 +RG1 +MH1 +0\.0988 /);
  });
});

describe("a leader whose roof isn't known", () => {
  const unknown = (m: ModelState, says: RegExp) => {
    const now = net(m);
    expect(now.leaders[0]?.area).toBeNull();
    expect([now.total("MH1"), now.total("OF1"), now.flow("P103")]).toEqual([null, null, null]);
    // What drains in above it is still known.
    expect(now.total("I1")).toBeCloseTo(before().total("I1")!, 9);
    expect(now.problems.join("\n")).toMatch(says);
    const field = (path: string) => CIVIL_FIELD_PROVIDER.fields!.find((f) => f.path === path)!.read!(m.elements[segmentOf(m, "P103")]!, { elements: m.elements } as never);
    expect([field("civil.pipe_flow"), field("civil.pipe_accum_q"), field("civil.hgl_out")]).toEqual([null, null, null]);
    expect(solveStormHydraulics(m.elements).problems.join("\n")).toMatch(/leave it out and read low/);
  };

  it("reads unknown, not 0, when no area is stated", () => {
    unknown(join(oneRoof(null), "RL-s1", "MH1"), /roof \(RL-s1\) brings a roof to MH1, but not every drain on it states its area.*unknown/);
  });

  it("reads unknown when no drain is drawn, until the leader states the area itself", () => {
    const foot = commit(site(), { type: "route_run", idPrefix: "RL", levelId: "lvl-site", domain: "pipe", size: pvc, elevationMm: 16 * FT, system: { id: "roof", kind: "storm", name: "roof" }, points: [{ ...pt(200, -40), elevationMm: 16 * FT }, { ...pt(200, -40), elevationMm: FT }] });
    unknown(join(foot, "RL-s1", "MH1"), /no roof area is stated for it/);
    const stated = net(join(foot, "RL-s1", "MH1", { ...C1, "handoff.quantity.tributary_area_m2": 400 }));
    expect(stated.total("MH1")! - before().total("MH1")!).toBeCloseTo(ROOF_CFS, 3);
    expect(stated.problems).toEqual([]);
  });

  it("reads unknown when one of two drains states no area, and adds both once it does", () => {
    unknown(join(twoDrains(), "RL-s1", "MH1", C1), /not every drain/);
    const both = net(join(twoDrains(SQFT_400_M2), "RL-s1", "MH1", C1));
    expect(both.leaders[0]?.drainIds).toEqual(["RD-1", "RD-2"]);
    expect(both.total("MH1")! - before().total("MH1")!).toBeCloseTo(2 * ROOF_CFS, 3);
  });

  it("refuses a script that read too little of the building to know", () => {
    const m = join(oneRoof(), "RL-s1", "MH1", C1);
    const read = (model: ModelState, kinds: readonly string[]) => CIVIL_STORM_NETWORK_READ.run(model, {}, { holdsAll: (k) => kinds.includes(k) });
    expect(read(m, ["part", "run_segment", "zone", "mep_system"])).toEqual({ refused: expect.stringMatching(/part_type.*run_fitting.*load_point/) });
    expect(read(join(oneRoof(null), "RL-s1", "MH1"), ["part", "part_type", "run_segment", "run_fitting", "load_point", "mep_system", "service_link"])).toMatchObject({ structures: expect.arrayContaining([expect.objectContaining({ id: "MH1", roof_runoff_cfs: null, total_runoff_cfs: null })]) });
    expect(read(site(), ["part", "run_segment", "zone", "mep_system"])).toMatchObject({ roofLeaders: [], problems: [] });
    // Reads with no such guard still say unknown, not a low figure.
    const slice = Object.fromEntries(Object.entries(m.elements).filter(([, el]) => el.kind !== "part_type"));
    expect(solveStormNetwork(slice).roofLeaders[0]?.area).toBeNull();
  });

  it("refuses when a link it hasn't read could join a building's roof, in both reads", () => {
    const link = { id: "lnk", kind: "service_link", version: 1, trade: "plumbing", role: "branch", source: { elementId: "RL-s1", port: "end", positions: [] }, members: [{ elementId: "MH1", connector: "in_n" }] };
    const m = oneRoof();
    const full = net({ ...m, elements: { ...m.elements, lnk: link } } as unknown as ModelState);
    expect(full.total("MH1")! - before().total("MH1")!).toBeCloseTo(0.95 * ROOF_CFS, 3);
    const kinds = ["part", "part_type", "run_segment", "run_fitting", "load_point", "mep_system", "zone"];
    for (const read of [CIVIL_STORM_NETWORK_READ, CIVIL_STORM_HYDRAULICS_READ]) {
      const scoped = (model: ModelState, held: readonly string[]) => read.run(model, {}, { complete: false, holdsAll: (k) => held.includes(k) });
      expect(scoped(m, kinds)).toEqual({ refused: expect.stringMatching(/Add service_link to reads\.kinds/) });
      expect(scoped(m, [...kinds, "service_link"])).not.toHaveProperty("refused");
      // A site with no building piping has no leader for a link to join.
      expect(scoped(site(), kinds)).not.toHaveProperty("refused");
    }
  });

  it("refuses when a link it read comes from a pipe it didn't", () => {
    const linked = withLink(oneRoof());
    const { ["RL-s1"]: _unread, ...rest } = linked.elements;
    const slice = { ...linked, elements: rest } as ModelState;
    for (const read of [CIVIL_STORM_NETWORK_READ, CIVIL_STORM_HYDRAULICS_READ]) {
      expect(read.run(slice, {}, { complete: false, holdsAll: (k) => k !== "run_segment" })).toEqual({ refused: expect.stringMatching(/link lnk pipes RL-s1 into this network.*didn't read it/) });
    }
  });

  it("gives no running total below a roof of unknown area", () => {
    const running = net(join(oneRoof(null), "RL-s1", "MH1", C1)).s.incremental();
    expect(() => running.totalAt("MH1")).toThrow(/unknown/);
    expect(() => running.totalAt("OF1")).toThrow(/unknown/);
    expect(to(running.totalAt("I1"), "cfs")).toBeCloseTo(before().total("I1")!, 9);
  });

  it("says so when the structure it was joined to is gone or reaches no outfall", () => {
    const m = join(oneRoof(), "RL-s1", "MH1", C1);
    const { MH1: _gone, ...rest } = m.elements;
    expect(solveStormNetwork(rest).problems.join("\n")).toMatch(/roof \(RL-s1\) was joined to MH1, which isn't in this model/);
    const alone = commit(m, { type: "place_part", partId: "MH9", typeId: "pt-manhole", levelId: "lvl-site", position: pt(0, 400), mark: "MH9" });
    expect(net(join(alone, "RL-s1", "MH9", C1)).problems.join("\n")).toMatch(/MH9, which doesn't drain to an outfall, so that roof isn't counted/);
  });
});

describe("a roof counted twice", () => {
  const catchment = (m: ModelState, x: number, y: number, surface: string): ModelState => {
    const outline = [pt(x, y), pt(x + 60, y), pt(x + 60, y + 60), pt(x, y + 60)];
    const zoned = commit(m, { type: "create_zone", zoneId: "C9", name: "C9 roof", purpose: "drainage_catchment", outline: { levelId: "lvl-site", outline }, servedBy: "I1" });
    return commit(zoned, { type: "set_element_values", elementIds: ["C9"], values: { [CIVIL_PARAM.surface]: surface } });
  };

  it("flags a roof that is also drawn as a catchment, whatever its surface", () => {
    const m = join(oneRoof(), "RL-s1", "MH1", C1);
    for (const surface of ["roof", "paved"]) {
      const now = net(catchment(m, 170, -70, surface));
      expect(now.leaders[0]?.alsoDrawnAs).toEqual(["C9"]);
      expect(now.problems.join("\n")).toMatch(/roof \(RL-s1\)'s roof is also drawn as C9 roof, so its rain is counted twice/);
    }
  });

  it("leaves another roof's catchment, and the paving beside this one, alone", () => {
    const m = join(oneRoof(), "RL-s1", "MH1", C1);
    expect(net(catchment(m, 0, -300, "roof")).problems).toEqual([]);
    expect(net(catchment(m, 201, -70, "paved")).problems).toEqual([]);
  });

  it("counts a leader once however it is joined twice", () => {
    const once = net(join(oneRoof(), "RL-s1", "MH1", C1));
    // The same pipe, by value and by a link.
    const link = { id: "lnk", kind: "service_link", version: 1, trade: "plumbing", role: "branch", source: { elementId: "RL-s1", port: "end", positions: [] }, members: [{ elementId: "MH1", connector: "in_n" }] };
    const m = join(oneRoof(), "RL-s1", "MH1", C1);
    const linked = net({ ...m, elements: { ...m.elements, lnk: link } } as unknown as ModelState);
    expect(linked.leaders).toHaveLength(1);
    expect(linked.total("MH1")).toBeCloseTo(once.total("MH1")!, 9);
    // The pipe, and the tie-in on its foot.
    const foot = commit(drain(site(), "RD-1", 200, -40, SQFT_400_M2), { type: "place_part", partId: "TIE", typeId: "pt-tie", partType: { ...ROOF_LEADER_TIE_IN_TYPE, connectors: ROOF_LEADER_TIE_IN_TYPE.connectors.map((c) => ({ ...c, systemKind: "storm", diameter: 101.6 })) }, levelId: "lvl-site", position: pt(200, -40), offsetMm: 0, mark: "TIE" });
    const piped = commit(foot, { type: "route_run", idPrefix: "RL", levelId: "lvl-site", domain: "pipe", size: pvc, elevationMm: 16 * FT, system: { id: "roof", kind: "storm", name: "roof" }, points: [], from: { kind: "part", partId: "RD-1", connectorId: "out" }, to: { kind: "part", partId: "TIE", connectorId: "in" } });
    // An edit can't put these values on a part, but a model written elsewhere can.
    const joinTie = (model: ModelState) => ({ ...model, elements: { ...model.elements, TIE: { ...model.elements["TIE"], values: { [HANDOFF_TARGET_ID_KEY]: "MH1", [HANDOFF_FROM_SYSTEM_KEY]: "storm", [HANDOFF_TO_SYSTEM_KEY]: "civil.storm", ...C1 } } } }) as unknown as ModelState;
    const tieOnly = net(joinTie(piped));
    expect(tieOnly.total("MH1")).toBeCloseTo(once.total("MH1")!, 6);
    const both = net(joinTie(join(piped, "RL-s1", "MH1", C1)));
    expect(both.total("MH1")).toBeCloseTo(once.total("MH1")!, 6);
  });

  it("counts each drain once when a leader is joined high and low, or a branch has a join of its own", () => {
    const offset = commit(drain(site(), "RD-1", 200, -40, SQFT_400_M2), { type: "route_run", idPrefix: "RL", levelId: "lvl-site", domain: "pipe", size: pvc, elevationMm: 16 * FT, system: { id: "roof", kind: "storm", name: "roof" }, from: { kind: "part", partId: "RD-1", connectorId: "out" }, points: [{ ...pt(200, -40), elevationMm: 16 * FT }, { ...pt(200, -30), elevationMm: 16 * FT }, { ...pt(200, -30), elevationMm: FT }] });
    const legs = Object.values(offset.elements).filter((e) => e.kind === "run_segment" && e.systemId === "roof").map((e) => e.id).sort();
    expect(legs).toHaveLength(3);
    for (const [a, b] of [[legs[0]!, legs[2]!], [legs[2]!, legs[1]!]] as const) {
      const now = net(join(join(offset, a, "MH1", C1), b, "MH1", C1));
      expect(now.total("MH1")! - before().total("MH1")!).toBeCloseTo(ROOF_CFS, 3);
      expect(now.problems).toEqual([]);
    }
    const branched = join(join(twoDrains(SQFT_400_M2), "RL-s1", "MH1", C1), "B-s1", "I1", C1);
    const now = net(branched);
    expect(now.leaders.map((l) => [l.id, l.drainIds])).toEqual([["B-s1", ["RD-2"]], ["RL-s1", ["RD-1"]]]);
    expect(now.total("OF1")! - before().total("OF1")!).toBeCloseTo(2 * ROOF_CFS, 3);
  });

  it("keeps the join on the leader's last pipe when it is split, and counts the roof once", () => {
    const valuesOf = (m: ModelState, id: string) => (m.elements[id] as { readonly values?: Readonly<Record<string, unknown>> }).values ?? {};
    const m = join(oneRoof(), "RL-s1", "MH1", { ...C1, "handoff.quantity.tributary_area_m2": 400 });
    const cut = commit(m, { type: "split_run", segmentId: "RL-s1", idPrefix: "split", atMm: 5 * FT });
    const now = net(cut);
    expect(now.total("MH1")! - before().total("MH1")!).toBeCloseTo(ROOF_CFS, 3);
    expect(now.leaders.map((l) => [l.id, l.drainIds])).toEqual([["split-s1", ["RD-1"]]]);
    expect(Object.keys(valuesOf(cut, "RL-s1")).filter((k) => k.startsWith("handoff."))).toEqual([]);
    expect(valuesOf(cut, "split-s1")).toMatchObject({ [HANDOFF_TARGET_ID_KEY]: "MH1", [HANDOFF_TO_SYSTEM_KEY]: "civil.storm" });
    // A link names the pipe it joins by id, so a split that would leave it at the cut is refused, not saved without the roof.
    expect(() => commit(withLink(oneRoof()), { type: "split_run", segmentId: "RL-s1", idPrefix: "split", atMm: 5 * FT })).toThrow(/link lnk joins the end of .*Delete the link, split/);
    // Drawn from the foot up, the last pipe is the piece at the start.
    const pipe = m.elements["RL-s1"];
    const drain1 = m.elements["RD-1"];
    if (pipe?.kind !== "run_segment" || drain1?.kind !== "part") throw new Error("expected a pipe and a drain");
    const end = pipe.links.start;
    const flipped = { ...m, elements: { ...m.elements, "RL-s1": { ...pipe, start: pipe.end, end: pipe.start, links: end ? { end } : {} }, "RD-1": { ...drain1, links: { out: { elementId: pipe.id, port: "end" as const } } } } } as ModelState;
    const up = commit(flipped, { type: "split_run", segmentId: "RL-s1", idPrefix: "split", atMm: 5 * FT });
    expect(valuesOf(up, "RL-s1")).toMatchObject({ [HANDOFF_TARGET_ID_KEY]: "MH1" });
    expect(valuesOf(up, "split-s1")).not.toHaveProperty([HANDOFF_TARGET_ID_KEY]);
    expect(net(up).total("MH1")! - before().total("MH1")!).toBeCloseTo(ROOF_CFS, 3);
  });

  it("counts a leader joined to two structures at one of them, and says which", () => {
    const m = join(oneRoof(), "RL-s1", "MH1", C1);
    const link = { id: "lnk", kind: "service_link", version: 1, trade: "plumbing", role: "branch", source: { elementId: "RL-s1", port: "end", positions: [] }, members: [{ elementId: "I2", connector: "out" }] };
    const now = net({ ...m, elements: { ...m.elements, lnk: link } } as unknown as ModelState);
    expect(now.total("OF1")! - before().total("OF1")!).toBeCloseTo(ROOF_CFS, 3);
    expect(now.problems).toEqual(["roof (RL-s1) is joined to both MH1 and I2; its roof is counted once, at the first"]);
  });

  it("adds nothing for an overflow drain, which stands in for the primary one", () => {
    const m = leader(drain(join(oneRoof(), "RL-s1", "MH1", C1), "ORD-1", 203, -40, SQFT_400_M2, ORD), "OL", "ORD-1", 203, -40, "overflow");
    const now = net(join(m, "OL-s1", "MH1", C1));
    expect(now.total("MH1")! - before().total("MH1")!).toBeCloseTo(ROOF_CFS, 3);
    expect(now.problems).toEqual([]);
  });
});

it("refuses a partial read whichever end of the link the unread roof leader is", () => {
  const linked = withLink(oneRoof());
  const link = linked.elements.lnk;
  if (link?.kind !== "service_link") throw new Error("expected a link");
  const ends = {
    source: linked,
    member: { ...linked, elements: { ...linked.elements, lnk: { ...link, source: { elementId: "MH1", port: "in_n", positions: [] }, members: [{ elementId: "RL-s1", connector: "end" }] } } } as unknown as ModelState,
  };
  for (const model of Object.values(ends)) {
    expect((net(model).total("MH1") ?? 0) - (before().total("MH1") ?? 0)).toBeCloseTo(0.95 * ROOF_CFS, 3);
    const { "RL-s1": _unread, ...rest } = model.elements;
    for (const read of [CIVIL_STORM_NETWORK_READ, CIVIL_STORM_HYDRAULICS_READ]) {
      expect(read.run({ ...model, elements: rest }, {}, { complete: false, holdsAll: (kind) => kind !== "run_segment" })).toMatchObject({ refused: expect.stringMatching(/pipes RL-s1 into this network/) });
    }
  }
});

it("refuses a partial read when the roof's pipe was read and its system wasn't, linked or joined", () => {
  const joined = join(oneRoof(), "RL-s1", "MH1", C1);
  const pipe = joined.elements["RL-s1"];
  if (pipe?.kind !== "run_segment") throw new Error("expected a pipe");
  // The same join with no service typed on it, so only the pipe's system says it is a roof's.
  const { "handoff.from_system_kind": _typed, ...values } = pipe.values ?? {};
  const untyped = { ...joined, elements: { ...joined.elements, "RL-s1": { ...pipe, values } } } as unknown as ModelState;
  for (const model of [withLink(oneRoof()), joined, untyped]) {
    expect((net(model).total("MH1") ?? 0) - (before().total("MH1") ?? 0)).toBeGreaterThan(0);
    const { roof, ...rest } = model.elements;
    expect(roof?.kind).toBe("mep_system");
    for (const read of [CIVIL_STORM_NETWORK_READ, CIVIL_STORM_HYDRAULICS_READ]) {
      expect(read.run({ ...model, elements: rest }, {}, { complete: false, holdsAll: (kind) => kind !== "mep_system" })).toMatchObject({ refused: expect.stringMatching(/roof.*mep_system/) });
    }
  }
});

it("refuses a partial read that left out every sign of a roof, and answers a site known to have none", () => {
  const { roof, lnk, "RL-s1": pipe, ...rest } = withLink(oneRoof()).elements;
  expect([roof?.kind, lnk?.kind, pipe?.kind]).toEqual(["mep_system", "service_link", "run_segment"]);
  const scope = (...left: string[]) => ({ complete: false, holdsAll: (kind: string) => !left.includes(kind) });
  for (const read of [CIVIL_STORM_NETWORK_READ, CIVIL_STORM_HYDRAULICS_READ]) {
    expect(read.run({ ...site(), elements: rest }, {}, scope("mep_system", "service_link", "run_segment"))).toEqual({ refused: expect.stringMatching(/storm piping.*Add mep_system, run_segment, service_link/) });
    expect(read.run(site(), {}, scope("mep_system", "service_link"))).toHaveProperty("refused");
    // Every system was read and none is a building's storm piping, or every join was and none is a roof's.
    expect(read.run(site(), {}, scope("service_link", "run_segment"))).not.toHaveProperty("refused");
    expect(read.run(site(), {}, scope("mep_system"))).not.toHaveProperty("refused");
  }
});
