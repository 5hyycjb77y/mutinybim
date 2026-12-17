/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove, checkWitness } from "../src";
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";
import type { ChainMove } from "../src/move-chain";

// A double-purchase fly line in section (world x across, z up). The operator hauls the arbor
// (the driver) in its rail at x 9000; the batten at x 0 moves twice as far the other way:
// z_batten + 2·z_arbor = 18000 − b, with the lift lines' stretch b ∈ [0, s]. The batten hangs,
// so landing it on the deck (z 0) means slack. Synthetic.
const C = 18000;
function fly(stretch: number, ratio: number | [number, number] = 2): PlanarChain {
  return {
    ground: "grid", driver: "arbor",
    links: [{ id: "grid" }, { id: "batten" }, { id: "arbor" }],
    joints: [
      { id: "lift", kind: "P", a: "grid", b: "batten", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0 } },
      { id: "arbor", kind: "P", a: "grid", b: "arbor", line: { at: [9000, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 3000, max: 9200 } },
    ],
    couplings: [{ id: "purchase", terms: [{ joint: "lift", ratio: 1 }, { joint: "arbor", ratio }], offset: [C - stretch, C], taut: { hangsOn: "lift" } }],
  };
}
const startAt = (arbor: number) => ({ batten: { x: 0, y: C - 2 * arbor, deg: 0 }, arbor: { x: 9000, y: arbor, deg: 0 } });

const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
/** The batten (pipe and a hanging lantern: x ±200, 600 below to 50 above the pipe) drawn with its pipe at zPipe. */
function theatre(zPipe: number, zArbor: number, electric?: { x: [number, number]; z: [number, number] }): ModelState {
  const elements: BimElement[] = [row("deck", "level", { name: "Deck", elevationMm: 0 })];
  const part = (id: string, min: number[], max: number[]) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: min.map((v, i) => (v + max[i]!) / 2), size: min.map((v, i) => max[i]! - v) }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "deck", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  part("batten", [-200, -3000, zPipe - 600], [200, 3000, zPipe + 50]);
  part("arbor", [8850, -150, zArbor], [9150, 150, zArbor + 1500]);
  if (electric) part("electric", [electric.x[0], -3000, electric.z[0]], [electric.x[1], 3000, electric.z[1]]);
  return { modelId: "fly", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const move = (stretch: number, from: number, to: number, ratio: number | [number, number] = 2): ChainMove => ({
  kind: "chain", chain: fly(stretch, ratio), frame: { originMm: [0, 0, 0], plane: "xz" }, links: { batten: "batten", arbor: "arbor" }, from, to, start: startAt(from),
});
const check = (stretch: number, from: number, to: number, electric?: { x: [number, number]; z: [number, number] }, ratio: number | [number, number] = 2) =>
  checkChainMove(theatre(C - 2 * from, from, electric), move(stretch, from, to, ratio), []);

describe("a double-purchase fly line with stretchy lift lines", () => {
  it("flies the batten out to 8.4 m while the arbor drops half as far: Clear, resting on the hanging batten", () => {
    const a = check(12, 8900, 4800);
    expect(a.state).toBe("clear");
    expect(a.proof.assumes.map((x) => x.id)).toContain("rope-taut-hanging-body");
    expect(checkWitness(a.proof.witness)).toMatchObject({ status: "ok" });
  });
  it("every enclosure holds every stretch: the batten ends in [8388, 8400] while the arbor is exact", () => {
    const p = certifyChain(fly(12), { from: 8900, to: 4800, start: startAt(8900) });
    expect(p.state).toBe("certified");
    const end = p.segments.at(-1)!;
    expect(end.end[1]![0]).toBeLessThanOrEqual(8388 + 1e-6);
    expect(end.end[1]![1]).toBeGreaterThanOrEqual(8400 - 1e-6);
    expect(end.end[4]![1] - end.end[4]![0]).toBeLessThan(1e-6);
    expect(checkChainWitness(fly(12), { from: 8900, to: 4800 }, p.segments)).toMatchObject({ ok: true });
  });
  it("an electric hanging in the batten's way blocks it, bracketed where its top reaches the pipe for some stretch", () => {
    const a = check(12, 8900, 4800, { x: [150, 600], z: [6000, 6200] });
    expect(a.state).toBe("blocked");
    // The lantern's top (pipe + 50) meets z 6000 at arbor (18000 − b − 5950)/2 ∈ [6019, 6025].
    const [lo, hi] = a.firstContact!.at;
    expect(Math.max(lo, hi)).toBeGreaterThanOrEqual(6019 - 1e-6);
    expect(Math.min(lo, hi)).toBeLessThanOrEqual(6025 + 1e-6);
  });
  it("a kiss inside the stretch band is Not proven; with no stretch the same pipe is Blocked, and 10 mm higher it clears", () => {
    // At full travel the lantern top is at 8450 − b: a pipe bottom at 8445 is met only for b < 5.
    const pipe = { x: [-600, 600] as [number, number], z: [8445, 8600] as [number, number] };
    expect(check(12, 8900, 4800, pipe).state).toBe("not-proven");
    expect(check(0, 8900, 4800, pipe).state).toBe("blocked");
    expect(check(12, 8900, 4800, { ...pipe, z: [8455, 8600] }).state).toBe("clear");
  });
  it("lowering the batten onto the deck may slacken the lines: Not proven, never Blocked", () => {
    const a = check(12, 8800, 9100);
    expect(a.state).toBe("not-proven");
    expect(a.proof.reasons.map((r) => r.reason)).toContain("wrap-slack-at-stop");
  });
  it("a sheave tolerance (ratio 1.999–2.001) widens the batten, and the checker refuses a proof against the exact ratio", () => {
    const tol = fly(0, [1.999, 2.001]), p = certifyChain(tol, { from: 8900, to: 4800, start: startAt(8900) });
    expect(p.state).toBe("certified");
    const b = p.segments.at(-1)!.end[1]!;
    expect(b[1] - b[0]).toBeGreaterThan(2 * 0.001 * 4800 - 1e-6); // 9.6 mm at the end of travel
    expect(checkChainWitness(tol, { from: 8900, to: 4800 }, p.segments)).toMatchObject({ ok: true });
    // A band holds the exact ratio's poses too; the reverse does not: an exact proof can't stand for the band.
    expect(checkChainWitness(fly(0), { from: 8900, to: 4800 }, p.segments)).toMatchObject({ ok: true });
    const exact = certifyChain(fly(0), { from: 8900, to: 4800, start: startAt(8900) });
    expect(checkChainWitness(tol, { from: 8900, to: 4800 }, exact.segments)).toMatchObject({ ok: false });
  });
  it("the checker reads the bands: an exact proof can't stand for a stretch band or a ratio band that contains it", () => {
    const exact = certifyChain(fly(0), { from: 8900, to: 4800, start: startAt(8900) });
    expect(checkChainWitness(fly(0), { from: 8900, to: 4800 }, exact.segments)).toMatchObject({ ok: true });
    expect(checkChainWitness(fly(12), { from: 8900, to: 4800 }, exact.segments)).toMatchObject({ ok: false });
    expect(checkChainWitness(fly(0, [2, 2.002]), { from: 8900, to: 4800 }, exact.segments)).toMatchObject({ ok: false });
  });
  it("a reeving row between slides that names no hanging body is a gear, not a rope: no rope assumption", () => {
    const gear: PlanarChain = { ...fly(0), couplings: [{ id: "purchase", terms: [{ joint: "lift", ratio: 1 }, { joint: "arbor", ratio: 2 }], offset: C }] };
    const a = checkChainMove(theatre(C - 2 * 8900, 8900), { ...move(0, 8900, 4800), chain: gear }, []);
    expect(a.proof.assumes.map((x) => x.id)).not.toContain("rope-taut-hanging-body");
  });
});
