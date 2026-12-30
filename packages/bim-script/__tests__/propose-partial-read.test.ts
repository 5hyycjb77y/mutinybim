/** @jest-environment node */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { asRevision, DEFAULT_SETTINGS, executeCommand, withUpgradePolicy, type Command, type ModelState, type ProposerAnswer } from "@permitzip/bim-kernel";
import type { ScriptReads } from "@permitzip/bim-library";
import { SERVER_FEATURES } from "@permitzip/bim-sync";
import { building, defineScript, runScript, sliceModel, units, type ScriptContext } from "../src";

installFirstPartyAddOns();
const FT = 304.8;
const features = new Set<string>(SERVER_FEATURES);
const withFeatures = <T>(fn: () => T): T => withUpgradePolicy((f) => features.has(f), fn);
const outline = [{ x: 0, y: 0 }, { x: 40 * FT, y: 0 }, { x: 40 * FT, y: 30 * FT }, { x: 0, y: 30 * FT }];

/** A 40 by 30 ft room with a door in the south wall and one in the north wall. */
function diningRoom(): ModelState {
  let model: ModelState = { modelId: "dining", revision: asRevision(0), elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const commands: unknown[] = [
    { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 },
    ...outline.map((start, i) => ({ type: "create_element", elementId: `w${i}`, levelId: "L1", kind: "wall", size: { thicknessMm: 150, heightMm: 3000 }, placement: { kind: "line", start, end: outline[(i + 1) % 4] } })),
    { type: "create_hosted", elementId: "d0", kind: "opening", openingType: "door", hostId: "w0", s: 20 * FT, side: 1, size: { widthMm: 6 * FT, heightMm: 2100 } },
    { type: "create_hosted", elementId: "d2", kind: "opening", openingType: "door", hostId: "w2", s: 20 * FT, side: 1, size: { widthMm: 6 * FT, heightMm: 2100 } },
    { type: "add_architecture", levelId: "L1", walls: [], openings: [], casework: [], rooms: [{ roomId: "dining", number: "101", name: "Dining", outline }] },
  ];
  for (const command of commands) {
    const done = withFeatures(() => executeCommand(model, command as Command));
    if (!done.ok) throw new Error(`${(command as Command).type}: ${done.error.message}`);
    model = done.model;
  }
  return model;
}

async function propose(reads: ScriptReads, body: (ctx: ScriptContext) => ProposerAnswer, model = diningRoom()): Promise<ProposerAnswer> {
  let answer: ProposerAnswer | undefined;
  const script = defineScript({ kind: "layout", reads, parameters: {}, run: (ctx) => { answer = body(ctx); ctx.report("Proposal", answer.summary); } });
  await withFeatures(() => runScript(script, { slice: sliceModel(model, script.manifest.reads, [], SERVER_FEATURES), values: {}, scriptHash: "sha256:propose" }));
  if (!answer) throw new Error("no answer");
  return answer;
}
const outlets = (ctx: ScriptContext, roomId = "dining") => ctx.propose("electrical.receptacles", { typeId: "builtin:duplex-receptacle@1", roomIds: [roomId], options: { mode: "density", preset: "heavy" } });

describe("proposing in a room the script was only partly given", () => {
  it("is refused, naming what to read, instead of passing with outlets in the doorways", async () => {
    await expect(propose({ levels: true, kinds: ["room"] }, (ctx) => outlets(ctx))).rejects.toThrow(/"wall", "opening", "component", "part", "part_type".*reads\.kinds/);
  });

  it("answers the same from a read that names those kinds as from the whole model", async () => {
    const whole = await propose({ all: true }, (ctx) => outlets(ctx));
    const named = await propose({ levels: true, kinds: ["room", "wall", "opening", "component", "part", "part_type"] }, (ctx) => outlets(ctx));
    expect(whole.passes).toBe(true);
    expect(named).toEqual(whole);
  });

  it("answers for a room the script drew itself, once it reads those kinds", async () => {
    const answer = await propose({ levels: true, kinds: ["wall", "opening", "component", "part", "part_type"] }, (ctx) => {
      const at = (x: number, y: number) => ({ x: units.ft(x), y: units.ft(y) });
      return outlets(ctx, building.room(ctx, { level: "L1", number: "201", name: "Office", outline: [at(100, 0), at(120, 0), at(120, 20), at(100, 20)] }));
    });
    expect(answer.ghosts.length).toBeGreaterThan(0);
  });

  it("refuses cleanouts on a drain without the fittings and parts that already serve it", async () => {
    let model = diningRoom();
    const routed = withFeatures(() => executeCommand(model, { type: "route_run", idPrefix: "san", levelId: "L1", domain: "pipe", size: { shape: "pipe", nominalMm: 100, material: "pvc" }, system: { id: "san", kind: "sanitary", name: "Sanitary" }, elevationMm: -500, points: [{ x: 0, y: 0 }, { x: 9000, y: 0 }] } as unknown as Command));
    if (!routed.ok) throw new Error(routed.error.message);
    model = routed.model;
    const drain = Object.values(model.elements).find((e) => e.kind === "run_segment")?.id ?? "";
    const cleanouts = (ctx: ScriptContext) => ctx.propose("plumbing.cleanouts", { typeId: "builtin:plumbing-cleanout-inline@1", roomIds: [drain] });
    await expect(propose({ levels: true, kinds: ["run_segment", "mep_system"] }, cleanouts, model)).rejects.toThrow(/"run_fitting", "part".*reads\.kinds/);
    const named = await propose({ levels: true, kinds: ["run_segment", "run_fitting", "part", "part_type", "mep_system", "service_catalog"] }, cleanouts, model);
    expect(named).toEqual(await propose({ all: true }, cleanouts, model));
  });

  it("is refused for a room the script drew over walls and doors it wasn't given", async () => {
    const draw = (ctx: ScriptContext) => {
      const at = (x: number, y: number) => ({ x: units.ft(x), y: units.ft(y) });
      return outlets(ctx, building.room(ctx, { level: "L1", number: "201", name: "Office", outline: [at(0, 0), at(40, 0), at(40, 30), at(0, 30)] }));
    };
    await expect(propose({ levels: true }, draw)).rejects.toThrow(/"wall", "opening".*reads\.kinds/);
    const spots = async (reads: ScriptReads) => (await propose(reads, draw)).ghosts.map((g) => g.position);
    expect(await spots({ levels: true, kinds: ["wall", "opening", "component", "part", "part_type"] })).toEqual(await spots({ all: true }));
  });
});
