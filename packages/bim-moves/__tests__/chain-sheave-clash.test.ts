/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove } from "../src";
import { certifyChain, type ChainLeg, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// A tower crane's trolley (synthetic, mm) runs out along a level jib. The hoist rope comes from the jib's
// heel at height 150, rides over trolley sheave T1 (centre trolley + (−150, 0), r 150, cw), down under the
// hook block's sheave H (hook + (150, 0), ccw), up over T2 (trolley + (450, 0), cw) and level along the jib
// to the tip sheave J at (TIP, 0), r 150 (cw), then down to a dead end. As the trolley runs out the run to
// the heel grows by what the run to the tip loses, so the hook holds its height (two parts, constant length).
// By hand T2's disc meets J's where trolley + 450 = TIP − 300: trolley = TIP − 750.
const TIP = 20000, HOOK = -5000;
const s = (link: string, center: [number, number], turn: "cw" | "ccw") => ({ link, center, radius: 150, turn });
function crane(tip = TIP, haulY?: number, spare = false): PlanarChain {
  const hoist: ChainLeg = { id: "hoist-rope", a: "jib", at: [-5000, 150], b: "jib", to: [tip + 150, -1000],
    over: [s("trolley", [-150, 0], "cw"), s("hook", [150, 0], "ccw"), s("trolley", [450, 0], "cw"), s("jib", [tip, 0], "cw")] };
  // The trolley's out-haul rope: a straight run from the trolley's nose to a ground point past the tip, measured only.
  const haul: ChainLeg[] = haulY === undefined ? [] : [{ id: "haul", a: "trolley", at: [700, haulY], b: "jib", to: [tip + 2000, haulY] }];
  // A tag line's sheave hung under the jib at (16000, −250), its rope measured only: T2's disc runs into it
  // where |trolley + 450 − 16000| < √(300² − 250²), from trolley 15384 on.
  if (spare) haul.push({ id: "tag", a: "jib", at: [15800, -600], b: "jib", to: [16200, -600], over: s("jib", [16000, -250], "cw") });
  // The rope length at the start (trolley 5000, hook 5000 below): its runs and arcs by hand.
  const x0 = 5000, len = (x0 - 150 + 5000) + 0.5 * Math.PI * 150 + 2 * (0 - HOOK) + Math.PI * 150 + 0.5 * Math.PI * 150 + (tip - (x0 + 450)) + 0.5 * Math.PI * 150 + (1000);
  return {
    ground: "jib", driver: "trolley",
    links: [{ id: "jib" }, { id: "trolley" }, { id: "hook" }],
    joints: [
      { id: "trolley", kind: "P", a: "jib", b: "trolley", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0], stops: { min: 0, max: 30000 } },
      { id: "hoist", kind: "P", a: "trolley", b: "hook", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0], stops: { min: -40000, max: -1000 } },
    ],
    legs: [hoist, ...haul],
    couplings: [{ id: "reeving", terms: [{ joint: "hoist-rope", ratio: 1 }], offset: len, taut: { hangsOn: "hoist" } }],
  };
}
const start = { trolley: { x: 5000, y: 0, deg: 0 }, hook: { x: 5000, y: HOOK, deg: 0 } };

describe("sheaves against sheaves, and runs against every sheave in the chain", () => {
  it("the trolley runs out 5 m to 12 m: certified, the hook holds its height (two parts, constant length); the checker agrees", () => {
    const ch = crane(), p = certifyChain(ch, { from: 5000, to: 12000, start });
    expect(p.state).toBe("certified");
    for (const seg of p.segments) { expect(seg.end[4]![0]).toBeGreaterThan(HOOK - 1e-6); expect(seg.end[4]![1]).toBeLessThan(HOOK + 1e-6); }
    expect(checkChainWitness(ch, { from: 5000, to: 12000 }, p.segments)).toMatchObject({ ok: true, to: 12000 });
  });

  it("run on toward the tip, T2's disc meets the tip sheave's: Not proven wrap-sheave-clash just short of TIP − 750", () => {
    const p = certifyChain(crane(), { from: 12000, to: 20000, start: { trolley: { x: 12000, y: 0, deg: 0 }, hook: { x: 12000, y: HOOK, deg: 0 } } });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-sheave-clash" });
    if (p.state !== "not-proven") return;
    expect(p.detail).toContain("hoist-rope's sheave 2 and hoist-rope's sheave 3");
    // Ran: halts at 19249.88 against 19250 by hand.
    expect(p.certifiedTo).toBeLessThan(TIP - 750);
    expect(p.certifiedTo).toBeGreaterThan(TIP - 751);
    expect(checkChainWitness(crane(), { from: 12000, to: p.certifiedTo }, p.segments)).toMatchObject({ ok: true });
    // The same prefix replayed with a tag-line sheave hung in T2's way: the checker finds the discs overlap ("clash").
    expect(checkChainWitness(crane(TIP, undefined, true), { from: 12000, to: p.certifiedTo }, p.segments)).toMatchObject({ ok: false, reason: "clash" });
    const tag = certifyChain(crane(TIP, undefined, true), { from: 12000, to: 20000, start: { trolley: { x: 12000, y: 0, deg: 0 }, hook: { x: 12000, y: HOOK, deg: 0 } } });
    expect(tag).toMatchObject({ state: "not-proven", reason: "wrap-sheave-clash", detail: "hoist-rope's sheave 2 and tag's sheave 0 may touch" });
    // Ran: 15384.155 against 15384.169 by hand.
    expect(tag.state === "not-proven" && tag.certifiedTo).toBeLessThan(16000 - 450 - Math.sqrt(300 ** 2 - 250 ** 2));
    expect(tag.state === "not-proven" && tag.certifiedTo).toBeGreaterThan(15383);
  });

  it("the out-haul rope, another leg, run under the tip sheave 100 into its disc: wrap-run-crosses-sheave at the start; 400 down it clears", () => {
    const cut = certifyChain(crane(TIP, -100), { from: 5000, to: 12000, start });
    expect(cut).toMatchObject({ state: "not-proven", reason: "wrap-run-crosses-sheave", certifiedTo: 5000 });
    expect(cut.state === "not-proven" && cut.detail).toContain("haul's run from its start to its end may cut through hoist-rope's sheave 3");
    const clear = certifyChain(crane(TIP, -400), { from: 5000, to: 12000, start });
    expect(clear.state).toBe("certified");
    expect(checkChainWitness(crane(TIP, -400), { from: 5000, to: 12000 }, clear.segments)).toMatchObject({ ok: true });
    expect(checkChainWitness(crane(TIP, -100), { from: 5000, to: 12000 }, clear.segments)).toMatchObject({ ok: false, reason: "cross" });
  });

  it("as a move: the clash is the move's reason", () => {
    const model: ModelState = { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };
    const a = checkChainMove(model, { kind: "chain", chain: crane(), frame: { originMm: [0, 0, 0], plane: "xz" }, links: {}, from: 12000, to: 20000,
      start: { trolley: { x: 12000, y: 0, deg: 0 }, hook: { x: 12000, y: HOOK, deg: 0 } } }, []);
    expect(a.state).toBe("not-proven");
    expect(a.proof.reasons.map((r) => r.reason)).toContain("wrap-sheave-clash");
  });
});
