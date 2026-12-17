/** @jest-environment node */
import { certifyChain } from "../src/geometry/chain";
import { fourBar, hatchStrut, roofHatch, type HatchDims } from "../src/geometry/chain-templates";
import { certifyFold, type FoldLeaves } from "../src/geometry/fold";
import {
  WITNESS_SCHEMA, chainTravel, checkWitness, composeAnswer, foldTravel, witnessDigest,
  type Assumption, type MoveWitness,
} from "../src/geometry/moves-answer";

const LEAF = 1.0668;
const door = (e: number): FoldLeaves => ({ a: LEAF, b: LEAF, e });
const symmetry: Assumption = { id: "fold-symmetry", statement: "Both leaves are the same width and hinge on one line", source: "door schedule (synthetic)" };
const clearFold = () => foldTravel(door(0.04), 88, certifyFold(door(0.04), 88));
const reseal = (w: Omit<MoveWitness, "digest">): MoveWitness => ({ ...w, digest: witnessDigest(w) });

describe("verdicts (D1, D3 and the contact grade)", () => {
  it("a certified fold with its assumption declared is Clear, listing the assumption", () => {
    const a = composeAnswer({ travel: clearFold(), needs: ["fold-symmetry"], declared: [symmetry] });
    expect(a.verdict).toBe("clear");
    expect(a.reasons).toEqual([{ reason: "certified" }]);
    expect(a.assumes).toEqual([symmetry]);
    expect(a.witness.assumes).toEqual([symmetry]);
  });

  it("D1: the same travel with the assumption undeclared fails closed", () => {
    const a = composeAnswer({ travel: clearFold(), needs: ["fold-symmetry"] });
    expect(a.verdict).toBe("not_proven");
    expect(a.reasons).toEqual([{ reason: "assumption-undeclared", detail: "fold-symmetry" }]);
  });

  it("a bind halts as Not proven with the solver's reason, never Blocked", () => {
    const k = door(-0.02), a = composeAnswer({ travel: foldTravel(k, 88, certifyFold(k, 88)) });
    expect(a.verdict).toBe("not_proven");
    expect(a.reasons[0]!.reason).toBe("bind-or-unresolved");
    expect(a.witness.state).toBe("halted");
    expect(a.witness.certifiedTo).toBeGreaterThan(78.88);
    expect(a.witness.certifiedTo).toBeLessThan(78.889);
  });

  it("D3: a margin shortfall stays Clear and adds a short requirement row", () => {
    const a = composeAnswer({ travel: clearFold(), requirements: [
      { id: "jamb-margin", requirement: "Clearance to the right jamb", unit: "m", required: 0.3, achieved: [0.2703, 0.2704] },
      { id: "head-margin", requirement: "Clearance to the head", unit: "m", required: 0.1, achieved: [0.15, 0.16] },
      { id: "post-margin", requirement: "Clearance to the post", unit: "m", required: 0.2, achieved: [0.19, 0.21] },
    ] });
    expect(a.verdict).toBe("clear");
    expect(a.requirements.map((r) => r.status)).toEqual(["short", "met", "not_proven"]);
  });

  it("Blocked needs an exact-graded contact; an outer overlap is only possible contact", () => {
    const exact = composeAnswer({ travel: clearFold(), contact: { grade: "exact", withId: "bollard-2", at: 53.94 } });
    expect(exact.verdict).toBe("blocked");
    expect(exact.reasons).toEqual([{ reason: "contact", detail: "bollard-2 at 53.94" }]);
    const outer = composeAnswer({ travel: clearFold(), contact: { grade: "outer", withId: "curtain-1", at: 40 } });
    expect(outer.verdict).toBe("not_proven");
    expect(outer.reasons[0]!.reason).toBe("contact-possible");
  });

  it("a witnessed contact stays Blocked even when an assumption is undeclared", () => {
    const a = composeAnswer({ travel: clearFold(), needs: ["fold-symmetry"], contact: { grade: "exact", withId: "bollard-2", at: 10 } });
    expect(a.verdict).toBe("blocked");
    expect(a.reasons.map((r) => r.reason)).toEqual(["contact", "assumption-undeclared"]);
  });

  it("contact past where a halted proof stops is not claimed; the halt is the answer", () => {
    const k = door(-0.02), t = foldTravel(k, 88, certifyFold(k, 88));
    const a = composeAnswer({ travel: t, contact: { grade: "exact", withId: "stop-block", at: 85 } });
    expect(a.verdict).toBe("not_proven");
    expect(a.reasons[0]!.reason).toBe("bind-or-unresolved");
  });

  it("margins of a Not proven answer are not graded", () => {
    const k = door(-0.02), a = composeAnswer({ travel: foldTravel(k, 88, certifyFold(k, 88)), requirements: [
      { id: "m", requirement: "x", unit: "m", required: 0.1, achieved: [0.5, 0.6] }] });
    expect(a.requirements[0]!.status).toBe("not_proven");
  });
});

describe("chain answers use the same shape and reason names", () => {
  it("a crank-rocker full turn is Clear; a non-Grashof four-bar halts with the shared reason", () => {
    const good = fourBar({ ground: 4, crank: 1, coupler: 4, rocker: 3 });
    const run = { from: 0, to: 360 };
    const a = composeAnswer({ travel: chainTravel(good.chain, run, certifyChain(good.chain, { ...run, start: good.start })) });
    expect(a.verdict).toBe("clear");
    expect(a.witness.kind).toBe("chain");
    expect(a.witness.driver).toEqual({ joint: good.chain.driver, unit: "deg", from: 0, to: 360 });
    const bad = fourBar({ ground: 4, crank: 2, coupler: 3, rocker: 2.5 });
    const p = certifyChain(bad.chain, { from: 0, to: 180, start: bad.start });
    const b = composeAnswer({ travel: chainTravel(bad.chain, { from: 0, to: 180 }, p) });
    expect(b.verdict).toBe("not_proven");
    expect(["bind-or-unresolved", "branch-not-joined"]).toContain(b.reasons[0]!.reason);
  });

  it("a strut-driven hatch reads its driver unit as length and halts at its hold-open stop", () => {
    const h: HatchDims = { lid: 0.9, thickness: 0.06, body: [0.35, -0.25], pin: 0.3, stopDeg: 90 };
    const t = roofHatch(h);
    const d = t.chain.joints.find((j) => j.id === t.chain.driver)!;
    const run = { from: hatchStrut(h, 0), to: 0.7 };
    const a = composeAnswer({ travel: chainTravel(t.chain, run, certifyChain(t.chain, { ...run, start: t.start })) });
    expect(a.witness.driver.unit).toBe(d.kind === "P" ? "len" : "deg");
    expect(a.verdict).toBe("not_proven");
    expect(a.reasons[0]!.reason).toBe("end-stop");
    expect(a.witness.certifiedTo).toBeCloseTo(hatchStrut(h, 90), 3);
  });
});

describe("witness: digest and the independent fold checker", () => {
  it("a fold witness re-checks ok without the solver, certified and halted", () => {
    const w = composeAnswer({ travel: clearFold() }).witness;
    expect(w.schema).toBe(WITNESS_SCHEMA);
    expect(w.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(checkWitness(w)).toEqual({ status: "ok", certifiedTo: 88 });
    const k = door(-0.02), h = composeAnswer({ travel: foldTravel(k, 88, certifyFold(k, 88)) }).witness;
    expect(checkWitness(h)).toEqual({ status: "ok", certifiedTo: h.certifiedTo });
  });

  it("the digest is stable across key order and catches any edit", () => {
    const w = composeAnswer({ travel: clearFold() }).witness;
    const { digest, ...body } = w;
    const shuffled = Object.fromEntries(Object.entries(body).reverse()) as Omit<MoveWitness, "digest">;
    expect(witnessDigest(shuffled)).toBe(digest);
    const edited = { ...w, assumes: [symmetry] };
    expect(checkWitness(edited)).toEqual({ status: "rejected", reason: "digest" });
  });

  it("a resealed witness that overclaims its range is rejected by the checker, not the digest", () => {
    const k = door(-0.02), { digest: _d, ...h } = composeAnswer({ travel: foldTravel(k, 88, certifyFold(k, 88)) }).witness;
    expect(checkWitness(reseal({ ...h, state: "certified", certifiedTo: 88 }))).toEqual({ status: "rejected", reason: "range" });
    const { digest: _e, ...c } = composeAnswer({ travel: clearFold() }).witness;
    expect(checkWitness(reseal({ ...c, params: door(-0.02) }))).toMatchObject({ status: "rejected" });
  });

  it("a chain witness re-checks ok through the solver-free chain checker; a resealed overclaim does not", () => {
    const t = fourBar({ ground: 4, crank: 1, coupler: 4, rocker: 3 }), run = { from: 0, to: 90 };
    const w = composeAnswer({ travel: chainTravel(t.chain, run, certifyChain(t.chain, { ...run, start: t.start })) }).witness;
    expect(checkWitness(w)).toEqual({ status: "ok", certifiedTo: 90 });
    const { digest: _d, ...body } = w;
    expect(checkWitness(reseal({ ...body, driver: { ...body.driver, to: 120 }, certifiedTo: 120 }))).toMatchObject({ status: "rejected" });
    expect(checkWitness(reseal({ ...body, segments: body.segments.slice(0, -1) }))).toEqual({ status: "rejected", reason: "range" });
  });

  it("refuses to seal a non-finite witness", () => {
    const t = clearFold();
    expect(() => composeAnswer({ travel: { ...t, certifiedTo: NaN } })).toThrow(/not finite/);
  });
});
