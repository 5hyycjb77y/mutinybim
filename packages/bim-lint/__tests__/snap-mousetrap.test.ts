/** @jest-environment node */
import { mousetrapFixture, solveMousetrap, MOUSETRAP_BASE, MOUSETRAP_PRESETS, type MousetrapKnobs } from "../src/geometry/snap-mousetrap";
import { sealSnap } from "../src/geometry/snap";
import { checkSnapWitness } from "../src/geometry/snap-witness";

const run = (k: MousetrapKnobs) => solveMousetrap(mousetrapFixture(k)).witness;
const statuses = (w: { claims: { rows: readonly { id: string; status: string }[] } }) => Object.fromEntries(w.claims.rows.map((r) => [r.id, r.status]));
const copy = (w: unknown): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, storedDigest: _s, ...body } = w; return { ...body, ...sealSnap(body) }; };
const fault = (w: any) => { const c = checkSnapWitness(reseal(w)); return c.ok ? "accepted" : c.fault; };
const row = (w: any, id: string) => w.claims.rows.find((r: any) => r.id === id);

const healthy = run(MOUSETRAP_PRESETS.healthy);

describe("the certified bistable mousetrap (synthetic spring steel)", () => {
  it("healthy: cocks stable, fires, energy met, every material row met, clear of the stop; the reader agrees", () => {
    expect(statuses(healthy)).toEqual({ stability: "met", fires: "met", "released-energy": "met", "model-validity": "met", "design-margin-yield": "met", "first-cycle-yield": "met", fatigue: "met", clearance: "met" });
    expect(checkSnapWitness(copy(healthy))).toMatchObject({ ok: true, status: "certified" });
  });
  it("the released energy is the strain energy between the detents, enclosed; its bending part is reported", () => {
    // Closed form at mid parameters: U = Eu·[½(ξc − H)² + (ξc² − H²)²/16], ξc = −(H + √(H² − 16))/2, U(fired) = 0.
    const H = 4.4, t = 0.8, xc = -(H + Math.sqrt(H * H - 16)) / 2, Eu = (200000 * 10 * t ** 5 * Math.PI ** 4) / (288 * 80 ** 3);
    const U = Eu * (0.5 * (xc - H) ** 2 + (xc * xc - H * H) ** 2 / 16), e = healthy.claims.energy!;
    expect(e.released[0] <= U && U <= e.released[1]).toBe(true);
    expect(e.bending[1]).toBeLessThan(e.released[0]);
  });
  it("the stress history is signed at fixed fibres and E enters once (peak equals E times the strain peak)", () => {
    const p = healthy.claims.peakStrain!, v = row(healthy, "model-validity").value;
    expect(v[0]).toBeLessThanOrEqual(p[0] * 199800 * (1 + 1e-12));
    expect(v[1]).toBeGreaterThanOrEqual(p[1] * 200200 * (1 - 1e-12));
  });
  it("safety factor 1.01, living on the edge: margins met with nothing spare, fatigue not proven", () => {
    const w = run(MOUSETRAP_PRESETS.edge);
    expect(statuses(w)).toMatchObject({ "design-margin-yield": "met", fatigue: "not_proven", fires: "met" });
    expect(statuses(run({ ...MOUSETRAP_PRESETS.edge, ny: 2 }))["design-margin-yield"]).toBe("short");
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
  it("too stiff for the trigger: never reaches the fold, fires short (witnessed by the stable chain)", () => {
    const w = run(MOUSETRAP_PRESETS.stiff);
    expect(row(w, "fires").status).toBe("short");
    expect(checkSnapWitness(copy(w))).toMatchObject({ ok: true, rows: { fires: "short" } });
  });
  it("too little trigger travel is short too", () => {
    expect(row(run({ ...MOUSETRAP_BASE, triggerTravel: 0.1 }), "fires").status).toBe("short");
  });
  it("a fold at the resolution edge: the trigger inside the bracket, fires not proven; finer resolution settles it", () => {
    const w = run(MOUSETRAP_PRESETS.resolution);
    expect(row(w, "fires").status).toBe("not_proven");
    expect(row(run({ ...MOUSETRAP_PRESETS.resolution, resolution: 1e-10 }), "fires").status).toBe("met");
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
  it("overstressed: validity short, so every elastic row and the fatigue are not proven (the paperclip)", () => {
    const w = run(MOUSETRAP_PRESETS.overstressed);
    expect(statuses(w)).toEqual({ stability: "not_proven", fires: "not_proven", "released-energy": "not_proven", "model-validity": "short", "design-margin-yield": "not_proven", "first-cycle-yield": "not_proven", fatigue: "not_proven", clearance: "not_proven" });
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
  it("a stop too low: the fired leaf rests within the clearance, short; a little higher, the overshoot bound decides", () => {
    expect(row(run({ ...MOUSETRAP_BASE, stopZ: 1.7 }), "clearance").status).toBe("short");
    expect(row(run({ ...MOUSETRAP_BASE, stopZ: 2.4 }), "clearance").status).toBe("not_proven");
  });
  it("not bistable (H = 3): no cocked detent, stability short and nothing else graded", () => {
    const w = run({ ...MOUSETRAP_BASE, H: 3 });
    expect(row(w, "stability").status).toBe("short");
    expect(row(w, "fires").status).toBe("not_proven");
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
  it("a defaulted factor is a refusal, never a default", () => {
    const f = mousetrapFixture(MOUSETRAP_BASE), w = solveMousetrap({ ...f, factors: { nf: 1.5 } }).witness;
    expect(row(w, "design-margin-yield").status).toBe("not_proven");
    expect(checkSnapWitness(copy(w)).ok).toBe(true);
  });
});

describe("the second reader rejects tampered mousetraps", () => {
  const edge = run(MOUSETRAP_PRESETS.edge), stiff = run(MOUSETRAP_PRESETS.stiff), over = run(MOUSETRAP_PRESETS.overstressed);
  it("21 a forged released energy", () => { const w = copy(healthy); w.claims.energy.released = [20, 21]; expect(fault(w)).toBe("claims"); });
  it("22 fatigue claimed met on the edge", () => { const w = copy(edge); row(w, "fatigue").status = "met"; expect(fault(w)).toBe("rows"); });
  it("23 fires claimed met for a trigger that is too weak", () => { const w = copy(stiff); row(w, "fires").status = "met"; expect(fault(w)).toBe("rows"); });
  it("24 the validity gate dropped (stability met on an overstressed leaf)", () => { const w = copy(over); row(w, "stability").status = "met"; expect(fault(w)).toBe("rows"); });
  it("25 a graded path that stops before the landing", () => { const w = copy(healthy); w.claims.path[1] = w.claims.snap.fired[0]; expect(fault(w)).toBe("claims"); });
  it("26 a forged strain peak", () => { const w = copy(healthy); w.claims.peakStrain = [1e-4, 2e-4]; expect(fault(w)).toBe("claims"); });
  it("27 a forged clearance reach", () => { const w = copy(healthy); w.claims.clearance.reach = [1, 1.1]; expect(fault(w)).toBe("claims"); });
  it("28 a defaulted ny graded met", () => { const w = copy(healthy); w.problem.factors = { nf: 1.5 }; expect(fault(w)).toBe("rows"); });
  it("29 a branch splice inside a mousetrap", () => {
    const w = copy(healthy), far = w.proof.past.cells.find((c: any) => c.kind === "root" && c.X[0] > 0), last = w.proof.up[w.proof.up.length - 1];
    w.proof.up.push({ lam: [last.lam[1], w.proof.past.lam[0]], X: far.X, y: far.y });
    expect(fault(w)).toBe("join");
  });
});
