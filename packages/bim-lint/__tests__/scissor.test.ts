/** @jest-environment node */
import { certifyChain, type ChainJoint, type PlanarChain } from "../src/geometry/chain";
import { checkScissor, scissorCurrent, scissorDigest, scissorReduction, SCISSOR_BASE, SCISSOR_PRESETS, type ScissorFixture, type ScissorWitness } from "../src/geometry/scissor";
import { checkScissorWitness, scissorSha } from "../src/geometry/scissor-witness";

// "The Scissor Lift" (toy № 65, for Tideglass): an n-stage scissor lowered from its raised pose toward the fold stop.
// The overconstrained loop is reduced to one unknown, t = tan(θ/2), by the stage-equality lemma; the approach to the
// folded (singular) pose is proven in that arm-angle form; scissor-witness.ts re-derives it all and imports nothing.
const run = (o: Partial<ScissorFixture> = {}) => checkScissor({ ...SCISSOR_BASE, ...o });
const copy = (w: ScissorWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, ...body } = w; return { ...body, digest: scissorDigest(body) }; };
const stows = run(SCISSOR_PRESETS.stows), shortRam = run(SCISSOR_PRESETS["short-ram"]), clips = run(SCISSOR_PRESETS["clips-beam"]), singular = run(SCISSOR_PRESETS.singular);
const screw = run({ stop: 0, stowMax: 420, drive: { kind: "screw", min: 100, max: 1450 } });
const status = (a: typeof stows) => a.rows.map((r) => [r.id, r.status]);

describe("the scissor lift: lowered from raised toward the fold stop, in the arm-angle form", () => {
  it("stows cleanly: every pose from 54° to the 3.5° stop is driven and clear; both rows met", () => {
    expect(stows).toMatchObject({ verdict: "clear", stop: "certified", requested: { deg: [3.5, 54] }, stopCell: null });
    expect(status(stows)).toEqual([["reaches-folded-stop", "met"], ["stow-height", "met"]]);
    // The verified range reaches past the stop (t's last edge sits just below tan(1.75°)).
    expect(stows.verified!.low.deg[0]).toBeLessThan(3.5);
    expect(stows.verified!.low.height[1]).toBeLessThan(700);
    expect(stows.rows[1]!.achieved[1]).toBeCloseTo(300 + 120 + 3 * 1400 * Math.sin((3.5 * Math.PI) / 180), 6);
    expect(checkScissorWitness(copy(stows.witness))).toMatchObject({ ok: true, cells: 101, stop: "certified", verdict: "clear", status: ["met", "met"] });
  });
  it("the height-per-ram gain climbs as the lift nears the fold; every cell's gain is an enclosure", () => {
    const g = stows.cells.map((c) => c.gain!);
    expect(g[0]![1]).toBeLessThan(4.3);
    expect(g.at(-1)![0]).toBeGreaterThan(20);
    for (let k = 1; k < g.length; k++) expect(g[k]![0]).toBeGreaterThan(g[k - 1]![0] - 0.5);
    // A screw on the base slider: dH/ds = −n·cot θ, unbounded at the fold.
    expect(screw.cells.at(-1)!.gain![1]).toBeLessThan(-1e6);
  });
  it("a short ram closes before the stop: short, with the shortfall in degrees and mm; every reachable pose is clear", () => {
    expect(shortRam).toMatchObject({ verdict: "clear", stop: "drive-limit" });
    expect(status(shortRam)).toEqual([["reaches-folded-stop", "short"], ["stow-height", "short"]]);
    const sc = shortRam.stopCell!;
    expect(sc.at.drive[1]).toBeLessThan(720);
    expect(sc.deg[1] - sc.at.deg[0]).toBeLessThan(1e-4);
    const s = shortRam.rows[0]!.shortfall!;
    expect(s.deg).toBeGreaterThan(11.5); expect(s.deg).toBeLessThan(11.53);
    expect(s.mm).toBeGreaterThan(832); expect(s.mm).toBeLessThan(833);
    expect(shortRam.rows[1]!.shortfall!.mm).toBeGreaterThan(808);
    expect(checkScissorWitness(copy(shortRam.witness))).toMatchObject({ ok: true, stop: "drive-limit", verdict: "clear", status: ["short", "short"] });
  });
  it("the gate swung out over the mezzanine edge clips the beam 68 mm down: Blocked, witnessed at a pose; the reader accepts the prefix", () => {
    expect(clips).toMatchObject({ verdict: "blocked", stop: "contact", stopCell: { clash: { piece: "gate", obstacle: "mezzanine-beam" } } });
    const sc = clips.stopCell!, startH = 300 + 120 + 4200 * Math.sin((54 * Math.PI) / 180);
    // The gate's bracket (150 mm below the deck top) meets the beam's top (3600 mm).
    expect(sc.at.height[0] - 150).toBeLessThan(3600);
    expect(sc.height[1] - 150).toBeGreaterThan(3600 - 0.01);
    expect(startH - sc.height[1]).toBeCloseTo(startH - 3750, 1);
    expect(status(clips)).toEqual([["reaches-folded-stop", "short"], ["stow-height", "short"]]);
    const c = checkScissorWitness(copy(clips.witness));
    expect(c).toMatchObject({ ok: true, stop: "contact", verdict: "blocked" });
    expect(c.accepted.mm).toBeGreaterThan(67); expect(c.accepted.mm).toBeLessThan(68.2);
  });
  it("a stop at the singular pose (arms flat): not proven; the verified range creeps to within 1e-9° and 1e-7 mm", () => {
    expect(singular).toMatchObject({ verdict: "not_proven", stop: "singular-stop" });
    expect(status(singular)).toEqual([["reaches-folded-stop", "not_proven"], ["stow-height", "not_proven"]]);
    expect(singular.halvings).toBeGreaterThan(20);
    expect(singular.closest!.deg).toBeLessThan(1e-9);
    expect(singular.closest!.mm).toBeLessThan(1e-7);
    expect(singular.stopCell!.t[0]).toBe(0);
    // The stop: the drive at the next halving point is the drive at 0, as stored.
    const at = singular.stopCell!.at.drive, z = singular.stopPose!.drive;
    expect(at[0] <= z[1] && at[1] >= z[0]).toBe(true);
    expect(checkScissorWitness(copy(singular.witness))).toMatchObject({ ok: true, stop: "singular-stop", verdict: "not_proven" });
    // A screw's drive is flat at the fold (ds/dθ = 0): its reading parts from flat later, at about 3e-5°.
    expect(screw.stop).toBe("singular-stop");
    expect(screw.closest!.deg).toBeLessThan(1e-4); expect(screw.closest!.deg).toBeGreaterThan(1e-6);
    expect(checkScissorWitness(copy(screw.witness)).ok).toBe(true);
    // A stop just off the flat is met.
    const near = run({ stop: 0.01, stowMax: 430 });
    expect(near).toMatchObject({ verdict: "clear", stop: "certified" });
    expect(status(near)).toEqual([["reaches-folded-stop", "met"], ["stow-height", "met"]]);
  });
  it("today's chain solver on the same loop (one pack, slider-driven) gives up near the flat: bind-or-unresolved", () => {
    const L = 1400, th = 54, c = Math.cos((th * Math.PI) / 180);
    const joints: ChainJoint[] = [
      { id: "drive", kind: "P", a: "base", b: "sl", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] },
      { id: "Alo", kind: "R", a: "base", b: "A", at: { a: [0, 0], b: [0, 0] } },
      { id: "Blo", kind: "R", a: "sl", b: "B", at: { a: [0, 0], b: [0, 0] } },
      { id: "mid", kind: "R", a: "A", b: "B", at: { a: [L / 2, 0], b: [L / 2, 0] } },
    ];
    const chain: PlanarChain = { ground: "base", links: [{ id: "base" }, { id: "sl" }, { id: "A" }, { id: "B" }], joints, driver: "drive" };
    const p = certifyChain(chain, { from: L * c, to: L, start: { sl: { x: L * c, y: 0, deg: 0 }, A: { x: 0, y: 0, deg: th }, B: { x: L * c, y: 0, deg: 180 - th } }, maxStep: 5 });
    expect(p.state).toBe("not-proven");
    if (p.state !== "not-proven") return;
    expect(p.reason).toBe("bind-or-unresolved");
    const gaveUp = (Math.acos(p.certifiedTo / L) * 180) / Math.PI;
    expect(gaveUp).toBeGreaterThan(0.05);
    // The arm-angle form on the same screw-driven stage gets three orders closer, and says why it stops.
    const one = run({ stages: 1, stop: 0, stowMax: undefined, drive: { kind: "screw", min: 100, max: 1450 }, deck: [], obstacles: [] });
    expect(one.stop).toBe("singular-stop");
    expect(one.closest!.deg * 1000).toBeLessThan(gaveUp);
  });
  it("the overconstraint: one pack is square (6n + 9), the twin packs repeat 6n + 8 rows; the reduction is exact (stage equality)", () => {
    expect(scissorReduction(3)).toEqual({ unknowns: 27, rows: 53, redundant: 26, reduced: "t = tan(θ/2), every pose explicit" });
    expect(stows.reduction).toEqual(scissorReduction(3));
    // Stage equality, numerically: with every stage at θ, the centre pins meet at mid-length and the stage tops stack.
    const L = 1400, n = 3;
    for (const deg of [0.5, 17, 54]) {
      const t = (deg * Math.PI) / 180, s = L * Math.cos(t), h = L * Math.sin(t);
      for (let k = 0; k < n; k++) {
        const a0 = [0, k * h], a1 = [s, (k + 1) * h], b0 = [s, k * h], b1 = [0, (k + 1) * h];
        expect(Math.hypot(a1[0]! - a0[0]!, a1[1]! - a0[1]!)).toBeCloseTo(L, 9);
        expect(Math.hypot((a0[0]! + a1[0]!) / 2 - (b0[0]! + b1[0]!) / 2, (a0[1]! + a1[1]!) / 2 - (b0[1]! + b1[1]!) / 2)).toBeLessThan(1e-9);
      }
    }
  });
  it("other stops, each re-derived by the reader: start out of stroke, a ram that toggles, an arm box at a bollard, an invalid fixture", () => {
    const cases: [Partial<ScissorFixture>, string, string][] = [
      [{ drive: { ...(SCISSOR_BASE.drive as any), closed: 300, stroke: 400 } }, "start-out-of-range", "not_proven"],
      [{ drive: { kind: "ram", base: [600, 300], arm: { along: 600, off: 0 }, closed: 10, stroke: 2000 } }, "drive-toggle", "not_proven"],
      [{ obstacles: [...SCISSOR_BASE.obstacles, { id: "bollard", x: [1300, 1500], z: [0, 400] }] }, "contact-possible", "not_proven"],
      [{ raised: 95 }, "fixture-invalid", "not_proven"],
      [{ drive: { kind: "screw", min: 100, max: 1300 } }, "drive-limit", "clear"],
    ];
    for (const [o, stop, verdict] of cases) {
      const a = run(o);
      expect(a).toMatchObject({ stop, verdict });
      expect(checkScissorWitness(copy(a.witness))).toMatchObject({ ok: true, stop, verdict });
    }
    expect(checkScissorWitness(copy(run(cases[0]![0]).witness)).accepted).toEqual({ deg: 0, mm: 0 });
  });
  it("digests hash the declared fixture and the stored numbers only: pinned, and the same from the reader's own SHA-256", () => {
    for (const a of [stows, shortRam, clips, singular]) {
      const { digest, ...body } = a.witness;
      expect(scissorSha(body)).toBe(digest);
    }
    expect([stows, shortRam, clips, singular].map((a) => a.witness.digest.slice(0, 19))).toEqual(PINNED);
    expect(JSON.stringify(run(SCISSOR_PRESETS.stows).witness)).toBe(JSON.stringify(stows.witness));
  });
  it("a stale answer: change the fixture after the check and the old answer is not current", () => {
    expect(scissorCurrent(stows, { ...SCISSOR_BASE })).toBe(true);
    expect(scissorCurrent(stows, { ...SCISSOR_BASE, stop: 3 })).toBe(false);
  });
});

const PINNED = ["sha256:83b95c7c64fb", "sha256:ed3c7cd9dd43", "sha256:6f0b4e844e78", "sha256:ba5ae69e6136"];

describe("the scissor reader refuses tampered witnesses", () => {
  const T: [string, () => any, string][] = [
    ["an edit without a new digest", () => { const w = copy(stows.witness); w.cells[3].height[0] -= 1; return w; }, "digest"],
    ["another schema", () => reseal({ ...copy(stows.witness), schema: "mutiny.scissor/0" }), "schema"],
    ["a deck height band narrowed", () => { const w = copy(stows.witness); w.cells[10].height[1] = w.cells[10].height[0]; return reseal(w); }, "enclosure"],
    ["a slope band narrowed", () => { const w = copy(stows.witness); w.cells[5].slope[0] = w.cells[5].slope[1]; return reseal(w); }, "enclosure"],
    ["a cell dropped from the middle", () => { const w = copy(stows.witness); w.cells.splice(40, 1); return reseal(w); }, "tiling"],
    ["the first cell dropped (starts below raised)", () => { const w = copy(stows.witness); w.cells.splice(0, 1); return reseal(w); }, "tiling"],
    ["certified claimed at the singular stop", () => { const w = copy(singular.witness); w.claims.stop = "certified"; w.claims.stopCell = null; return reseal(w); }, "stop"],
    ["Blocked flipped to Clear", () => { const w = copy(clips.witness); w.claims.verdict = "clear"; return reseal(w); }, "verdict"],
    ["a short row marked met", () => { const w = copy(shortRam.witness); w.claims.rows[0].status = "met"; return reseal(w); }, "rows"],
    ["the contact blamed on another piece", () => { const w = copy(clips.witness); w.claims.stopCell.clash.piece = "guardrail"; return reseal(w); }, "clash"],
    ["a shorter ram declared under the same cells", () => { const w = copy(stows.witness); w.fixture.drive.closed = 720; return reseal(w); }, "drive"],
    ["an obstacle moved into the path", () => { const w = copy(stows.witness); w.fixture.obstacles[0].x = [1000, 1200]; w.fixture.obstacles[0].z = [1500, 1600]; return reseal(w); }, "clash"],
    ["the singular stop's halving point moved", () => { const w = copy(singular.witness); w.claims.stopCell.at.t /= 2; return reseal(w); }, "enclosure"],
    ["the closest approach shrunk", () => { const w = copy(singular.witness); w.claims.closest.deg /= 1000; return reseal(w); }, "range"],
    ["the reduction's counts edited", () => { const w = copy(stows.witness); w.claims.reduction.redundant = 0; return reseal(w); }, "reduction"],
    ["the stop pose moved", () => { const w = copy(stows.witness); w.claims.stopPose = copy(clips.witness).claims.verified.low; return reseal(w); }, "range"],
    ["a contact renamed a drive limit", () => { const w = copy(clips.witness); w.claims.stop = "drive-limit"; delete w.claims.stopCell.clash; return reseal(w); }, "stop"],
    ["a slope sign flipped", () => { const w = copy(stows.witness); const s = w.cells[7].slope; w.cells[7].slope = [-s[1], -s[0]]; return reseal(w); }, "enclosure"],
    ["the verified range's low pose moved", () => { const w = copy(stows.witness); w.claims.verified.low = w.claims.stopPose; w.claims.verified.low.t *= 1.0001; return reseal(w); }, "range"],
  ];
  for (const [name, make, fault] of T) it(`${name}: ${fault}`, () => expect(checkScissorWitness(make())).toMatchObject({ ok: false, fault }));
  it("at least 12 tampers", () => expect(T.length).toBeGreaterThanOrEqual(12));
});
