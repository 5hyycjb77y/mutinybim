/** @jest-environment node */
import { certifyFold, type FoldLeaves, type FoldProof } from "../src/geometry/fold";
import {
  airDensity, dispatchProfile, doorwayHeat, energyPlusMinuteSeries, gosneyOlamaKgPerS, type DoorwayInput, type Range,
} from "../src/geometry/doorway-heat";

// Neon's synthetic 14 × 14 ft four-fold bay door and 594 m³ bay.
const W = 4.2672, H = 4.2672, LEAF = 1.0668;
const leaves: FoldLeaves = { a: LEAF, b: LEAF, e: 0.04 };
let proof: FoldProof;
beforeAll(() => { proof = certifyFold(leaves, 88); });

const P0 = 101325;
const at = (x: number): Range => [x, x];
const base = (over: Partial<DoorwayInput> = {}): DoorwayInput => ({
  fold: { leaves, proof }, widthM: W, heightM: H, profile: dispatchProfile(7, 15, 7, 88),
  indoorC: at(15), outdoorC: at(-30), pressurePa: at(P0), bayVolumeM3: at(594), windMs: [0, 1], flowFactor: [0.8, 1.0], ...over,
});
const bounded = (input: DoorwayInput) => {
  const r = doorwayHeat(input);
  if (r.verdict !== "EmpiricalBounded") throw new Error(`withheld: ${r.reason} ${r.detail}`);
  return r;
};

it("matches the Gosney-Olama formula by hand at −30 / +15 °C", () => {
  // Hand: ρc = 101325/(287.05·243.15) = 1.45173, ρw = 1.22501, Fm = 0.95786,
  // ṁ = 0.221 · 18.21 · 1.45173 · √(9.81 · 4.2672 · 0.156169) · 0.95786 = 14.3085 kg/s.
  expect(airDensity(P0, -30)).toBeCloseTo(1.45173, 5);
  expect(airDensity(P0, 15)).toBeCloseTo(1.22501, 5);
  expect(gosneyOlamaKgPerS(18.21, H, airDensity(P0, -30), airDensity(P0, 15))).toBeCloseTo(14.3085, 3);
  expect(gosneyOlamaKgPerS(18.21, H, 1.2, 1.2)).toBe(0);
});

it("steady hold: the held-temperature end is ṁ·cp·ΔT·t exactly, and the cooling end sits below it", () => {
  const profile = [{ tS: 0, deg: 88 }, { tS: 10, deg: 88 }];
  const r = bounded(base({ profile, flowFactor: at(1) }));
  const area = r.steps[0]!.areaM2[1];
  for (const s of r.steps) expect(s.areaM2[1]).toBe(area);
  const mdot = gosneyOlamaKgPerS(area, H, airDensity(P0, -30), airDensity(P0, 15));
  expect(r.energyJ[1] / (mdot * 1006 * 45 * 10)).toBeCloseTo(1, 9);
  expect(r.massKg[1]).toBeCloseTo(mdot * 10, 6);
  expect(r.energyJ[0]).toBeLessThan(r.energyJ[1]);
  expect(r.indoorEndC).toBeLessThan(15);
  expect(r.indoorEndC).toBeGreaterThan(-30);
});

it("is monotonic in ΔT and in open time", () => {
  const byOut = [-10, -20, -30, -40].map((t) => bounded(base({ outdoorC: at(t) })).energyJ);
  const byHold = [0, 15, 30, 60].map((h) => bounded(base({ profile: dispatchProfile(7, h, 7, 88) })).energyJ);
  for (const series of [byOut, byHold]) for (let i = 1; i < series.length; i++) {
    expect(series[i]![0]).toBeGreaterThan(series[i - 1]![0]);
    expect(series[i]![1]).toBeGreaterThan(series[i - 1]![1]);
  }
});

it("withholds when the fold proof does not cover the schedule, the bay or wind is unknown, or Fr > 1", () => {
  const bind = { a: LEAF, b: LEAF, e: -0.02 };
  const short = certifyFold(bind, 88);
  expect(short.state).toBe("not-proven");
  const r = doorwayHeat(base({ fold: { leaves: bind, proof: short } }));
  expect(r.verdict === "Unverified" && r.reason).toBe("fold-not-certified");
  // The same not-proven proof still covers a schedule that stops short of the bind.
  expect(doorwayHeat(base({ fold: { leaves: bind, proof: short }, profile: dispatchProfile(6, 15, 6, 70) })).verdict).toBe("EmpiricalBounded");
  const reason = (over: Partial<DoorwayInput>) => { const x = doorwayHeat(base(over)); return x.verdict === "Unverified" ? x.reason : x.verdict; };
  expect(reason({ bayVolumeM3: undefined })).toBe("bay-volume-unknown");
  expect(reason({ windMs: undefined })).toBe("wind-unknown");
  expect(reason({ windMs: [0, 8] })).toBe("wind-froude-over-1");
  expect(reason({ outdoorC: at(20) })).toBe("no-buoyancy");
});

it("exports a one-minute series that conserves the integrated mass", () => {
  const r = bounded(base());
  for (const startS of [0, 50]) {
    const rows = energyPlusMinuteSeries(r, airDensity(P0, 15), startS);
    expect(rows).toHaveLength(startS ? 2 : 1);
    for (const j of [0, 1] as const) {
      expect(rows.reduce((s, x) => s + x.massKg[j], 0)).toBeCloseTo(r.massKg[j], 6);
      expect(rows.reduce((s, x) => s + x.flowM3PerS[j] * 60 * airDensity(P0, 15), 0)).toBeCloseTo(r.massKg[j], 6);
    }
  }
});

it("synthetic polar vortex: +15 / −30 °C, 14 × 14 ft door, 594 m³ bay (numbers ran; compare with Neon as reported)", () => {
  const dispatch = bounded(base());
  const calm = bounded(base({ windMs: [0, 0], flowFactor: at(1) }));
  const held60 = bounded(base({ windMs: [0, 0], flowFactor: at(1), profile: dispatchProfile(7, 60, 7, 88) }));
  // Pure cooling effect: a 22 s full-open hold (Neon's area-time equivalent). The held end scales
  // exactly with area, so rescale it to the low area before comparing.
  const hold22 = bounded(base({ windMs: [0, 0], flowFactor: at(1), profile: [{ tS: 0, deg: 88 }, { tS: 22, deg: 88 }] }));
  const [aLo, aHi] = hold22.steps[0]!.areaM2;
  const rc = airDensity(P0, -30), rw = airDensity(P0, 15);
  const full = gosneyOlamaKgPerS(W * H, H, rc, rw);
  const MJ = (j: number) => +(j / 1e6).toFixed(3);
  const out = {
    densityContrast: +((rc - rw) / ((rc + rw) / 2)).toFixed(4),
    fullDoorKgPerS: +full.toFixed(3),
    openAreaAt88M2: dispatch.steps.find((s) => s.tS >= 10)!.areaM2.map((a) => +a.toFixed(3)),
    dispatchMJ: dispatch.energyJ.map(MJ), dispatchKg: dispatch.massKg.map((m) => +m.toFixed(1)), indoorEndC: +dispatch.indoorEndC.toFixed(2),
    froudeMaxAt1ms: +dispatch.froudeMax.toFixed(3),
    loOverHiMinus1: +(calm.energyJ[0] / calm.energyJ[1] - 1).toFixed(4),
    coolingEffect22sHold: +(hold22.energyJ[0] / (hold22.energyJ[1] * aLo / aHi) - 1).toFixed(4),
    hold60overHold15: [+(held60.energyJ[0] / calm.energyJ[0]).toFixed(3), +(held60.energyJ[1] / calm.energyJ[1]).toFixed(3)],
    defeaters: dispatch.defeaters.length,
  };
  console.log(JSON.stringify(out));
  expect(out.densityContrast).toBeCloseTo(0.1694, 3); // Neon: 16.94 %
  expect(dispatch.energyJ[0]).toBeGreaterThan(0);
  expect(dispatch.defeaters.some((d) => d.includes("−21.8") || d.includes("-21.8"))).toBe(true);
  expect(dispatch.defeaters.some((d) => d.includes("594"))).toBe(true);
});
