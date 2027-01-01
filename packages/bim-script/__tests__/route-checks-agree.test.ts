// SPDX-License-Identifier: Apache-2.0
/**
 * @jest-environment node
 *
 * The checks that say a person can walk somewhere or turn round there, asked about one and the same model. None may
 * call a way clear that another one blocks, or that something it didn't read could block.
 */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, withUpgradePolicy, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { serverProtocol } from "@permitzip/bim-sync";
import { building, defineScript, runScript, sliceModel, units, type ScriptContext, type SliceModelOptions } from "../src";

installFirstPartyAddOns();

const mm = units.mm;
const at = (x: number, y: number) => ({ x: mm(x), y: mm(y) });
const rect = (x0: number, y0: number, x1: number, y1: number) => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
const empty = (): ModelState => ({ modelId: "route-checks-agree", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS });

/** One report from a script run on an empty model, with what the host read of the linked models. */
async function ask<T>(read: (ctx: ScriptContext) => T, links: SliceModelOptions = {}): Promise<T> {
  const script = defineScript({ kind: "layout", reads: { all: true }, parameters: {}, run(ctx) { ctx.report("r", read(ctx)); } });
  const slice = sliceModel(empty(), script.manifest.reads, [], serverProtocol().features, {}, links);
  const out = await withUpgradePolicy(() => true, () => runScript(script, { slice, values: {}, scriptHash: "sha256:route-checks-agree" }));
  if (out.kind !== "edits") throw new Error(JSON.stringify(out));
  return out.report?.[0]?.value as T;
}

interface Floor { readonly holes?: readonly (readonly ReturnType<typeof at>[])[]; readonly extra?: (ctx: ScriptContext, level: string) => void }
/** A walled 12 m by 6 m floor with a room at each end: West (x 0 to 2 m) and East (x 10 to 12 m), and Middle between them over y 2 to 4 m. */
function floor(ctx: ScriptContext, { holes, extra }: Floor): string {
  const level = building.level(ctx, { name: "Upper", elevation: mm(3000) });
  building.floor(ctx, { id: "deck", level, points: rect(0, 0, 12_000, 6000), ...(holes ? { holes } : {}), thickness: mm(200) });
  building.walls(ctx, { level, points: rect(0, 0, 12_000, 6000), closed: true, thickness: mm(100), height: mm(2800) });
  for (const [number, outline] of [["W", rect(0, 2000, 2000, 4000)], ["E", rect(10_000, 2000, 12_000, 4000)], ["M", rect(5000, 2000, 7000, 4000)]] as const) building.space(ctx, { level, number, name: "Room", outline });
  extra?.(ctx, level);
  return level;
}
const answers = (setup: Floor = {}, links: SliceModelOptions = {}) => ask((ctx) => {
  const level = floor(ctx, setup), width = mm(900);
  const ends = { from: { at: at(1000, 3000), label: "West" }, to: { at: at(11_000, 3000), label: "East" } };
  const egress = building.egressRoutes(ctx, { routes: [{ name: "A", stops: ["W", "E"] }], width }).routes[0];
  const found = building.pathOfTravel(ctx, { level, from: [{ space: "W" }], to: [ends.to], width });
  return {
    egress, found, phase: building.pathOfTravelInPhases(ctx, { level, ...ends, width, phaseIds: ["phase-new"] }).phases[0],
    straight: building.measurePathOfTravel(ctx, { level, points: [ends.from.at, ends.to.at], width }),
    turn: building.turningSpace(ctx, { space: "M", diameter: mm(900), band: { bottom: mm(50), top: mm(2000) } }),
  };
}, links);
type Answers = Awaited<ReturnType<typeof answers>>;
const metres = (a: Answers) => a.found.routes[0]?.length?.value ?? 0;

describe("holes in the floor", () => {
  /** Right across Middle, 4 m by 2 m, with floor left north and south of it. */
  const shaft = rect(4000, 2000, 8000, 4000);

  it("every check says the way is clear on a whole floor", async () => {
    const a = await answers();
    expect(a.egress).toMatchObject({ status: "continuous" });
    expect(a.found.routes[0]).toMatchObject({ status: "reached", clear: true });
    expect(a.phase).toMatchObject({ verdict: "clear" });
    expect(a.straight).toMatchObject({ status: "clear", blockedBy: [] });
    expect(a.turn).toMatchObject({ result: "fits" });
  });

  it("path of travel goes round the hole egress routes go round, and no check crosses it", async () => {
    const a = await answers({ holes: [shaft] });
    expect(a.egress).toMatchObject({ status: "continuous" });
    expect(a.found.routes[0]).toMatchObject({ status: "reached", clear: true });
    // Straight across is 10 m. Round the corners of the hole at half the width is over 10.3 m, and the two agree on it.
    expect(metres(a)).toBeGreaterThan(10.3);
    expect(Math.abs(metres(a) * 1000 - (a.egress?.lengthMm ?? 0))).toBeLessThan(150);
    expect(a.straight).toMatchObject({ status: "blocked", blockedBy: [{ leg: 1, by: "hole in floor deck", distance: { value: 0 }, exact: true }] });
    expect(a.turn).toMatchObject({ result: "too_small", diameterMm: { found: 0 } });
  });

  it("names the hole a start stands over, and the hole beside a turning circle", async () => {
    const start = await ask((ctx) => {
      const level = floor(ctx, { holes: [shaft] });
      return building.pathOfTravel(ctx, { level, from: [{ at: at(6000, 3000) }], to: [{ at: at(1000, 3000) }], width: mm(900) }).routes[0];
    });
    expect(start).toMatchObject({ status: "no_route", inside: "hole in floor deck", message: "The origin is inside hole in floor deck." });
    const { turn } = await answers({ holes: [rect(5950, 2000, 8000, 4000)] });
    expect(turn).toMatchObject({ result: "fits", limitedBy: expect.arrayContaining([expect.objectContaining({ elementId: "deck", floorHole: true })]) });
  });

  it("walks over a hole another floor fills, a hole narrower than 300 mm and a hole in a slab overhead", async () => {
    const filled = (ctx: ScriptContext, level: string): void => { building.floor(ctx, { id: "infill", level, points: shaft, thickness: mm(200) }); };
    const overhead = (ctx: ScriptContext, level: string): void => { building.floor(ctx, { id: "canopy", level, points: rect(0, 0, 12_000, 6000), holes: [shaft], thickness: mm(200), baseOffset: mm(2800) }); };
    for (const setup of [{ holes: [shaft], extra: filled }, { holes: [rect(5900, 2900, 6199, 3200)] }, { extra: overhead }]) {
      const a = await answers(setup);
      expect(a.egress).toMatchObject({ status: "continuous" });
      expect(a.straight).toMatchObject({ status: "clear" });
      expect(a.turn).toMatchObject({ result: "fits" });
      expect(Math.abs(metres(a) * 1000 - (a.egress?.lengthMm ?? 0))).toBeLessThan(150);
    }
  });
});
