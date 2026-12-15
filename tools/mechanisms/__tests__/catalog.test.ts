/** @jest-environment node */
import { BUILT, CAM_CROSSED, CAM_HELD_COVERED, ELASTIC_COVERED, certifiableBy, classOf, JUDGED_3D, JUDGED_ELASTIC, JUDGED_VEHICLE, MECHANISMS, CAM_HELD_RELABEL, CONTACT_COVERED, ROW_COVERED, SPATIAL_COVERED, STEER_COVERED, NEEDS, needs, needsNow, PAVED_CHAIN, phaseTable, READ_E, READ_S, recount, statusOf, TIER_3D, TIER_C, type Capability, type MechClass, type Need } from "../catalog";

const count = <T extends string>(xs: T[]) => xs.reduce<Record<string, number>>((o, x) => ({ ...o, [x]: (o[x] ?? 0) + 1 }), {});

it("parses all 360 rows with no markdown escapes left", () => {
  expect(MECHANISMS).toHaveLength(360);
  expect(MECHANISMS.map((m) => m.id)).toEqual(Array.from({ length: 360 }, (_, i) => `M${String(i + 1).padStart(3, "0")}`));
  for (const m of MECHANISMS) {
    expect(JSON.stringify(m)).not.toContain("\\\\");
    expect(m.source).toMatch(/^https:\/\/[a-z0-9.-]+\//);
    expect(Number.isInteger(m.dof)).toBe(true);
  }
  // Neon's code frequencies.
  expect(count(MECHANISMS.flatMap((m) => m.pairs))).toEqual({
    R: 297, STOP: 278, P: 215, FRIC: 145, ROLL: 126, GEAR: 109, WRAP: 89, SPRING: 88, CAM: 56, FLEX: 44, WEIGHT: 31, H: 25, S: 7, E: 4, C: 3,
  });
  expect(MECHANISMS.filter((m) => m.envelopeOverride).map((m) => m.id)).toEqual(
    ["M006", "M007", "M011", "M043", "M048", "M067", "M069", "M115", "M130", "M165", "M314"]);
});

it("reproduces Neon's 41 / 91 / 184 / 44 split from the rules, row by row", () => {
  const mismatches = MECHANISMS.filter((m) => classOf(m) !== m.class).map((m) => `${m.id}: stated ${m.class}, derived ${classOf(m)}`);
  console.log(JSON.stringify({ classMismatches: mismatches }));
  expect(mismatches).toEqual([]);
  expect(count(MECHANISMS.map((m) => classOf(m)))).toEqual({ NOW: 41, CHAIN: 91, CONTACT: 184, FLEX: 44 } satisfies Record<MechClass, number>);
  // Strict kinematic pairs, no envelope overrides: 30 / 92 / 194 / 44.
  expect(count(MECHANISMS.map((m) => classOf(m, false)))).toEqual({ NOW: 30, CHAIN: 92, CONTACT: 194, FLEX: 44 });
});

it("today: 41 certifiable, and each blocked row says what it still needs", () => {
  const now = certifiableBy([]);
  expect(now.certifiable).toHaveLength(41);
  expect(now.blocked).toHaveLength(319);
  const door = now.blocked.find((b) => b.mechanism.id === "M013")!; // accordion patio door
  expect(door.stillNeeds.sort()).toEqual(["CHAIN", "ROLL"]);
  expect(now.blocked.filter((b) => b.stillNeeds.includes("CHAIN"))).toHaveLength(310);
});

it("reproduces Neon's phase table and the unlock lenses", () => {
  const table = phaseTable();
  console.log(JSON.stringify({ phases: table }));
  expect(table.map((p) => p.cumulative)).toEqual([41, 132, 160, 207, 265, 316, 360]);
  // Alternative orders Neon notes: ROLL before GEAR → 162; CAM before WRAP → 244.
  expect(phaseTable([null, "CHAIN", "ROLL"]).at(-1)!.cumulative).toBe(162);
  expect(phaseTable([null, "CHAIN", "GEAR", "ROLL", "CAM"]).at(-1)!.cumulative).toBe(244);
  // Lens 1 (standalone from NOW) and lens 2 (marginal after CHAIN).
  const alone = (c: Capability) => MECHANISMS.filter((m) => { const n = needs(m); return n.size === 1 && n.has(c); }).length;
  const postChain = (c: Capability) => certifiableBy(["CHAIN", c]).certifiable.length - certifiableBy(["CHAIN"]).certifiable.length;
  expect({ CHAIN: alone("CHAIN"), GEAR: alone("GEAR"), ROLL: alone("ROLL"), CAM: alone("CAM"), WRAP: alone("WRAP"), FLEX: alone("FLEX") })
    .toEqual({ CHAIN: 91, GEAR: 0, ROLL: 4, CAM: 0, WRAP: 0, FLEX: 5 });
  expect({ GEAR: postChain("GEAR"), ROLL: postChain("ROLL"), CAM: postChain("CAM"), WRAP: postChain("WRAP"), FLEX: postChain("FLEX") })
    .toEqual({ GEAR: 28, ROLL: 30, CAM: 18, WRAP: 9, FLEX: 15 });
});

it("flags source quality per row", () => {
  const q = count(MECHANISMS.map((m) => m.sourceQuality));
  console.log(JSON.stringify({ sourceQuality: q }));
  expect(q).toEqual({ wikipedia: 151, "standards-storefront": 86, government: 55, other: 68 });
});

describe("the re-count, 14 Dec (capabilities built on claude/moves-answer)", () => {
  it("Neon's coarse capabilities are all started, so the coarse count flatters: 360 of 360", () => {
    expect(certifiableBy(["CHAIN", "GEAR", "ROLL", "WRAP", "CAM", "FLEX"]).certifiable).toHaveLength(360);
  });

  const TIERS: Need[] = ["3D-W", "3D-M", "3D-K", "S-PLANAR", "E-PLANAR"];
  const ROUND18 = BUILT.filter((n) => n !== "ELASTIC-PHYSICS" && n !== "ELASTIC-DECLARED" && n !== "CAM-FORCE" && n !== "SPATIAL-ROW" && n !== "STEER-PROGRAM" && n !== "CONTACT-ROW" && n !== "ROW-PROOF" && n !== "ROW-DECLARED");
  const ROUND16 = ROUND18.filter((n) => n !== "3D-M-CAM");
  const ROUND15 = ROUND16.filter((n) => n !== "PAVE-CHAIN");
  const ROUND14 = ROUND15.filter((n) => !TIERS.includes(n));

  it("before the 3D tiers and readings (round 14's built set): 262 fully, 91 partly, 7 not yet", () => {
    expect(recount({ built: ROUND14 }).totals).toEqual({ fully: 262, declared: 0, partly: 91, not: 7 });
  });

  it("strict, with W, M, K and the S/E readings built (round 15): 270 fully, 86 partly, 4 not yet (+8 rows, each named)", () => {
    beforeRound20Lanes(() => {
    const r = recount({ built: ROUND15 }), before = recount({ built: ROUND14 });
    console.log(JSON.stringify({ recount: r.totals, blockers: r.blockers }));
    expect(r.totals).toEqual({ fully: 270, declared: 0, partly: 86, not: 4 });
    const moved = r.rows.filter((x, i) => x.status === "fully" && before.rows[i]!.status !== "fully");
    const basis = (id: string) => r.rows.find((x) => x.mechanism.id === id)!.needs.filter((n) => TIERS.includes(n.need)).map((n) => n.need);
    expect(Object.fromEntries(moved.map((x) => [x.mechanism.id, basis(x.mechanism.id)]))).toEqual({
      M084: ["3D-W"], M204: ["S-PLANAR"], M258: ["3D-W"], M260: ["S-PLANAR"], M269: ["3D-W"], M345: ["3D-M"], M346: ["3D-M"], M354: ["3D-M"],
    });
    expect(r.rows.filter((x) => x.status === "not").map((x) => x.mechanism.id)).toEqual(["M141", "M143", "M277", "M279"]);
    });
  });

  /** The census before round 20's 3D and vehicle lanes: their row lists held out for the call. */
  const R26 = ["M029", "M319", "M356"];
  const beforeRound26 = (f: () => void) => {
    const keep = Object.fromEntries(R26.map((id) => [id, ROW_COVERED[id]!]));
    for (const id of R26) delete ROW_COVERED[id];
    try { f(); } finally { Object.assign(ROW_COVERED, keep); }
  };
  const beforeRound25 = (f: () => void) => {
    const rc = { ...ROW_COVERED };
    for (const id of Object.keys(rc)) delete ROW_COVERED[id];
    try { f(); } finally { Object.assign(ROW_COVERED, rc); }
  };
  const beforeRound24 = (f: () => void) => beforeRound25(() => {
    const cc = { ...CONTACT_COVERED };
    for (const id of Object.keys(cc)) delete CONTACT_COVERED[id];
    try { f(); } finally { Object.assign(CONTACT_COVERED, cc); }
  });
  const beforeRound21 = (f: () => void) => beforeRound24(() => {
    const rl = { ...CAM_HELD_RELABEL };
    for (const id of Object.keys(rl)) delete CAM_HELD_RELABEL[id];
    try { f(); } finally { Object.assign(CAM_HELD_RELABEL, rl); }
  });
  const beforeRound20Lanes = (f: () => void) => beforeRound21(() => {
    const sp = { ...SPATIAL_COVERED }, st = { ...STEER_COVERED };
    for (const id of Object.keys(sp)) delete SPATIAL_COVERED[id];
    for (const id of Object.keys(st)) delete STEER_COVERED[id];
    try { f(); } finally { Object.assign(SPATIAL_COVERED, sp); Object.assign(STEER_COVERED, st); }
  });

  /** The census as it stood before round 20's elastic remainders: those rows held out of ELASTIC_COVERED for the call. */
  const ROUND20_ELASTIC = ["M235", "M205", "M206", "M212", "M231", "M218", "M219", "M222", "M349"];
  const beforeRound20Elastic = (f: () => void) => {
    const saved = ROUND20_ELASTIC.map((id) => [id, ELASTIC_COVERED[id]] as const);
    for (const id of ROUND20_ELASTIC) delete ELASTIC_COVERED[id];
    try { f(); } finally { for (const [id, c] of saved) if (c) ELASTIC_COVERED[id] = c; }
  };

  it("strict, with paved chains (round 16, pave-chain.ts): 280 fully, 76 partly, 4 not yet (+10 rows, each with its basis)", () => {
    beforeRound20Lanes(() => {
    beforeRound20Elastic(() => {
    const r = recount({ built: ROUND16 }), before = recount({ built: ROUND15 });
    console.log(JSON.stringify({ recount: r.totals, blockers: r.blockers }));
    expect(r.totals).toEqual({ fully: 280, declared: 0, partly: 76, not: 4 });
    const moved = r.rows.filter((x, i) => x.status === "fully" && before.rows[i]!.status !== "fully");
    expect(moved.map((x) => x.mechanism.id)).toEqual(["M096", "M099", "M103", "M105", "M166", "M248", "M254", "M275", "M287", "M298"]);
    expect(moved.map((x) => x.mechanism.id).sort()).toEqual(Object.keys(PAVED_CHAIN).sort());
    for (const x of moved) {
      // Each moved on PAVE-CHAIN alone (in place of its DOF3+ or TIER-PAVE), a judgement with its reading.
      expect(before.rows.find((b) => b.mechanism.id === x.mechanism.id)!.missing).toEqual(["PAVE-CHAIN"]);
      expect(x.needs.some((n) => n.need === "DOF3+" || n.need === "TIER-PAVE")).toBe(false);
      expect(x.needs.find((n) => n.need === "PAVE-CHAIN")).toMatchObject({ basis: "judgement", why: `pave-chain.ts: ${PAVED_CHAIN[x.mechanism.id]}` });
      expect(x.mechanism.dof).toBeLessThanOrEqual(3);
    }
    expect(r.blockers.map((b) => [b.need, b.blocks, b.unlocksAlone])).toEqual([
      // CAM-FORCE's 21 rows split once the hold was audited (round 20): 7 covered (CAM_HELD_COVERED), 14 CAM-HELD-OTHER.
      ["CAM-HELD-OTHER", 14, 13], ["ELASTIC", 11, 11], ["TIER-PAVE", 24, 7], ["CAM-FORCE", 7, 7], ["DOF3+", 24, 6], ["FLEX-PAVE", 6, 4],
      ["VEHICLE-STEER", 4, 4], ["3D-SE3", 5, 3], ["3D-M-CAM", 3, 3], ["ELASTIC-PHYSICS", 2, 2], ["3D-K-CHAIN", 12, 0], ["3D-S3", 1, 0],
    ]);
    expect(r.rows.filter((x) => x.status === "not").map((x) => x.mechanism.id)).toEqual(["M141", "M143", "M277", "M279"]);
    });
    });
  });

  it("strict, with crossed cams (round 16 crossed cam variant, globoid hand-over): 283 fully (+M271, M272, M352, each a judgement)", () => {
    beforeRound20Lanes(() => {
    const r = recount({ built: ROUND18 }), before = recount({ built: ROUND16 });
    expect(r.totals).toEqual({ fully: 283, declared: 0, partly: 73, not: 4 });
    const moved = r.rows.filter((x, i) => x.status === "fully" && before.rows[i]!.status !== "fully");
    expect(moved.map((x) => x.mechanism.id)).toEqual(["M271", "M272", "M352"]);
    expect(moved.map((x) => x.mechanism.id).sort()).toEqual(Object.keys(CAM_CROSSED).sort());
    for (const x of moved) {
      expect(before.rows.find((b) => b.mechanism.id === x.mechanism.id)!.missing).toEqual(["3D-M-CAM"]);
      expect(x.needs.some((n) => n.need === "3D-M-ROWS")).toBe(false);
      expect(x.needs.find((n) => n.need === "3D-M-CAM")).toMatchObject({ basis: "judgement", why: `crossed cam: ${CAM_CROSSED[x.mechanism.id]}` });
    }
    // The globoidal indexer moved with its hand-over proven (crossed-globoid.ts): the judgement names it.
    expect(CAM_CROSSED.M271).toMatch(/handed over/);
    expect(statusOf(MECHANISMS.find((m) => m.id === "M271")!).missing).toEqual([]);
    });
  });

  it("strict, with the elastic rows (round 19, CAM-FORCE not yet built): 283 → 285 covered-physics, 0 covered-declared, each row with its basis", () => {
    beforeRound20Lanes(() => {
    beforeRound20Elastic(() => {
    const r = recount({ built: BUILT.filter((n) => n !== "CAM-FORCE") }), before = recount({ built: ROUND18 });
    console.log(JSON.stringify({ recount: r.totals, blockers: r.blockers }));
    expect(r.totals).toEqual({ fully: 285, declared: 0, partly: 71, not: 4 });
    const moved = r.rows.filter((x, i) => x.status !== before.rows[i]!.status).map((x) => [x.mechanism.id, x.status]);
    expect(moved).toEqual([["M207", "fully"], ["M359", "fully"]]);
    expect(Object.keys(ELASTIC_COVERED).sort()).toEqual(["M207", "M359"]);
    for (const [id] of moved) {
      expect(before.rows.find((b) => b.mechanism.id === id)!.missing).toEqual(["ELASTIC-PHYSICS"]);
      expect(needsNow(MECHANISMS.find((m) => m.id === id)!).find((n) => n.need === "ELASTIC-PHYSICS")).toMatchObject({ basis: "judgement", why: `${JUDGED_ELASTIC[id as string]}: ${ELASTIC_COVERED[id as string]!.why}` });
    }
    // The rest stay ELASTIC, each decided in ELASTIC_COVERED's note (M212, M205, M219, M231, M356 among them).
    for (const id of ["M205", "M212", "M219", "M231", "M356"]) expect(statusOf(MECHANISMS.find((m) => m.id === id)!).missing).toContain("ELASTIC");
    expect(JUDGED_ELASTIC.M216).toBeUndefined();
    // A row covered only on declared data counts apart, never as physics (shown on a stand-in entry, then removed).
    ELASTIC_COVERED.M212 = { basis: "declared", why: "stand-in" };
    try {
      expect(statusOf(MECHANISMS.find((m) => m.id === "M212")!).status).toBe("declared");
      expect(recount({ built: BUILT.filter((n) => n !== "CAM-FORCE") }).totals).toEqual({ fully: 285, declared: 1, partly: 70, not: 4 });
    } finally { delete ELASTIC_COVERED.M212; }
    });
    });
  });

  it("strict, with the spring- and weight-held cam audited (round 20): 285 → 292; 7 rows covered, 14 stay CAM-HELD-OTHER", () => {
    beforeRound20Lanes(() => {
    beforeRound20Elastic(() => {
    const r = recount(), before = recount({ built: BUILT.filter((n) => n !== "CAM-FORCE") });
    console.log(JSON.stringify({ recount: r.totals, blockers: r.blockers }));
    expect(before.totals).toEqual({ fully: 285, declared: 0, partly: 71, not: 4 });
    expect(r.totals).toEqual({ fully: 292, declared: 0, partly: 64, not: 4 });
    const moved = r.rows.filter((x, i) => x.status === "fully" && before.rows[i]!.status !== "fully").map((x) => x.mechanism.id);
    expect(moved).toEqual(["M026", "M030", "M120", "M121", "M342", "M351", "M358"]);
    expect(Object.keys(CAM_HELD_COVERED).sort()).toEqual(moved);
    // Every other CAM + SPRING/WEIGHT row still counts as blocked, on CAM-HELD-OTHER (which is not built).
    const held = MECHANISMS.filter((m) => !m.envelopeOverride && needsNow(m, { judgement: false }).some((n) => n.need === "CAM-FORCE") && !CAM_HELD_COVERED[m.id]).map((m) => m.id);
    expect(held).toEqual(["M005", "M025", "M029", "M062", "M075", "M093", "M132", "M152", "M174", "M211", "M256", "M270", "M319", "M343"]);
    for (const id of held) expect(statusOf(MECHANISMS.find((m) => m.id === id)!).missing).toContain("CAM-HELD-OTHER");
    expect(r.blockers.find((b) => b.need === "CAM-HELD-OTHER")).toMatchObject({ blocks: 14, unlocksAlone: 13 });
    expect(r.blockers.find((b) => b.need === "CAM-FORCE")).toBeUndefined();
    // M256 also needs TIER-PAVE, so it would not move alone.
    expect(statusOf(MECHANISMS.find((m) => m.id === "M256")!).missing.sort()).toEqual(["CAM-HELD-OTHER", "TIER-PAVE"]);
    });
    });
  });

  it("strict, with the elastic remainders (round 20): 292 → 293 physics (+M235) and 8 covered on declared data; M253 and M356 stay ELASTIC", () => {
    beforeRound20Lanes(() => {
    const r = recount();
    console.log(JSON.stringify({ recount: r.totals, blockers: r.blockers }));
    expect(r.totals).toEqual({ fully: 293, declared: 8, partly: 55, not: 4 });
    const declared = r.rows.filter((x) => x.status === "declared").map((x) => x.mechanism.id);
    expect(declared).toEqual(["M205", "M206", "M212", "M218", "M219", "M222", "M231", "M349"]);
    expect(statusOf(MECHANISMS.find((m) => m.id === "M235")!).status).toBe("fully");
    for (const id of ["M253", "M356"]) expect(statusOf(MECHANISMS.find((m) => m.id === id)!).missing).toEqual(["ELASTIC"]);
    expect(r.blockers.find((b) => b.need === "ELASTIC")).toMatchObject({ blocks: 2, unlocksAlone: 2 });
    });
  });

  it("strict, with the 3D lane and the Service Yard (round 20): 293 → 329 physics + 8 declared; 22 partly, 1 not", () => {
    beforeRound21(() => {
    const r = recount();
    console.log(JSON.stringify({ recount: r.totals, blockers: r.blockers }));
    expect(r.totals).toEqual({ fully: 329, declared: 8, partly: 22, not: 1 });
    const row = (id: string) => MECHANISMS.find((m) => m.id === id)!;
    // 36 rows read by Astra's three solvers; 33 move, the other three keep a need of their own.
    expect(Object.keys(SPATIAL_COVERED)).toHaveLength(36);
    for (const id of Object.keys(SPATIAL_COVERED)) expect(needsNow(row(id)).map((n) => n.need)).toContain("SPATIAL-ROW");
    expect(Object.keys(SPATIAL_COVERED).filter((id) => statusOf(row(id)).status !== "fully")).toEqual(["M146", "M147", "M256"]);
    expect(statusOf(row("M146")).missing).toEqual(["FLEX-PAVE"]);
    expect(statusOf(row("M147")).missing).toEqual(["FLEX-PAVE"]);
    expect(statusOf(row("M256")).missing).toEqual(["CAM-HELD-OTHER"]);
    expect(statusOf(row("M246")).status).toBe("fully"); // six-axis arm
    // Vehicles: three programs proven; the centre-pivot loader stays open (steady articulation only).
    for (const id of ["M141", "M277", "M279"]) expect(statusOf(row(id)).status).toBe("fully");
    expect(r.rows.filter((x) => x.status === "not").map((x) => x.mechanism.id)).toEqual(["M143"]);
    // What is left: 14 CAM-HELD-OTHER, 6 FLEX-PAVE, 2 ELASTIC, 1 VEHICLE-STEER.
    expect(Object.fromEntries(r.blockers.map((b) => [b.need, b.blocks]))).toEqual({ "CAM-HELD-OTHER": 14, "FLEX-PAVE": 6, ELASTIC: 2, "VEHICLE-STEER": 1 });
    // The capability needs stay unbuilt: these are row-by-row readings.
    for (const n of ["DOF3+", "TIER-PAVE", "3D-K-CHAIN", "3D-S3", "3D-SE3", "VEHICLE-STEER"] as Need[]) expect(NEEDS[n].built).toBeNull();
    });
  });

  it("round 21, held contacts: no row covered; four relabelled (M005, M062, M211 → CAPTURED-TRACK; M152 → SEAL-COMPRESSION)", () => {
    beforeRound24(() => {
    const r = recount();
    expect(r.totals).toEqual({ fully: 329, declared: 8, partly: 22, not: 1 });
    expect(Object.fromEntries(r.blockers.map((b) => [b.need, b.blocks]))).toEqual({ "CAM-HELD-OTHER": 10, "FLEX-PAVE": 6, "CAPTURED-TRACK": 3, ELASTIC: 2, "SEAL-COMPRESSION": 1, "VEHICLE-STEER": 1 });
    for (const [id, rl] of Object.entries(CAM_HELD_RELABEL)) expect(statusOf(MECHANISMS.find((m) => m.id === id)!).missing).toEqual([rl.need]);
    for (const n of ["CAPTURED-TRACK", "SEAL-COMPRESSION", "CAM-HELD-OTHER"] as Need[]) expect(NEEDS[n].built).toBeNull();
    });
  });

  it("round 24, Dot's four lanes: 329 → 332 physics (+M270, M211, M152); eight ideal assemblies move no row", () => {
    beforeRound25(() => {
    const r = recount();
    expect(r.totals).toEqual({ fully: 332, declared: 8, partly: 19, not: 1 });
    const row = (id: string) => MECHANISMS.find((m) => m.id === id)!;
    for (const id of Object.keys(CONTACT_COVERED)) {
      expect(statusOf(row(id)).status).toBe("fully");
      expect(needsNow(row(id)).map((n) => n.need)).toContain("CONTACT-ROW");
    }
    expect(Object.fromEntries(r.blockers.map((b) => [b.need, b.blocks]))).toEqual({ "CAM-HELD-OTHER": 9, "FLEX-PAVE": 6, "CAPTURED-TRACK": 2, ELASTIC: 2, "VEHICLE-STEER": 1 });
    for (const n of ["CAPTURED-TRACK", "SEAL-COMPRESSION", "CAM-HELD-OTHER"] as Need[]) expect(NEEDS[n].built).toBeNull();
    });
  });

  it("round 25, one proof per row: 332 → 348 physics + 9 declared (M253 on declared pads); M029, M319, M356 stay open", () => {
    beforeRound26(() => {
    const r = recount();
    expect(r.totals).toEqual({ fully: 348, declared: 9, partly: 3, not: 0 });
    const row = (id: string) => MECHANISMS.find((m) => m.id === id)!;
    for (const [id, c] of Object.entries(ROW_COVERED)) {
      expect(statusOf(row(id)).status).toBe(c.basis === "physics" ? "fully" : "declared");
      expect(needsNow(row(id)).map((n) => n.need)).toContain(c.basis === "physics" ? "ROW-PROOF" : "ELASTIC-DECLARED");
    }
    expect(Object.fromEntries(r.blockers.map((b) => [b.need, b.blocks]))).toEqual({ "CAM-HELD-OTHER": 2, ELASTIC: 1 });
    for (const id of ["M029", "M319", "M356"]) expect(statusOf(row(id)).status).toBe("partly");
    for (const n of ["CAPTURED-TRACK", "CAM-HELD-OTHER", "FLEX-PAVE", "VEHICLE-STEER", "ELASTIC"] as Need[]) expect(NEEDS[n].built).toBeNull();
    });
  });

  it("round 26, the last three rows on declared laws: 348 physics + 12 declared = 360 of 360", () => {
    const r = recount();
    expect(r.totals).toEqual({ fully: 348, declared: 12, partly: 0, not: 0 });
    expect(r.blockers).toEqual([]);
    const row = (id: string) => MECHANISMS.find((m) => m.id === id)!;
    for (const id of R26) {
      expect(statusOf(row(id)).status).toBe("declared");
      expect(needsNow(row(id)).map((n) => n.need)).toContain("ROW-DECLARED");
    }
    // The general capabilities stay unbuilt: every one of these closings is a row-by-row proof.
    for (const n of ["CAM-HELD-OTHER", "ELASTIC"] as Need[]) expect(NEEDS[n].built).toBeNull();
  });

  it("composed (every tier assumed to compose with pavings and couplings): 301 physics + 8 declared; 8 rows still wait on that", () => {
    beforeRound20Lanes(() => {
    const strict = recount(), composed = recount({ compose: true });
    // Round 15's plan count was 284; the paved chains add the seven dof-3 rows (M096, M099, M103, M166, M248, M254, M287);
    // round 19's elastic rows add M207 and M359; round 20 adds M235 (physics) and eight rows on declared data.
    expect(composed.totals).toEqual({ fully: 301, declared: 8, partly: 47, not: 4 });
    const waiting = composed.rows.filter((x, i) => x.status === "fully" && strict.rows[i]!.status !== "fully").map((x) => x.mechanism.id);
    expect(waiting).toEqual(["M097", "M209", "M225", "M244", "M290", "M292", "M305", "M350"]);
    // The faucet (dof 2) is read along one driver; both its drivers at once need a paving.
    expect(statusOf(MECHANISMS.find((m) => m.id === "M209")!).missing).toEqual(["TIER-PAVE"]);
    });
  });

  it("fields only (no hand lists): 313 / 44 / 3, so the judgement screens cost 21 rows", () => {
    expect(recount({ judgement: false }).totals).toEqual({ fully: 313, declared: 0, partly: 44, not: 3 });
  });

  it("every 3D, C, S and E row has a tier or a reading, so no row is left needing the bare '3D'", () => {
    for (const id of Object.keys(JUDGED_3D)) expect(TIER_3D[id]).toBeDefined();
    const by = (c: string) => MECHANISMS.filter((m) => m.pairs.includes(c as never) && !m.envelopeOverride && !JUDGED_VEHICLE[m.id]).map((m) => m.id);
    for (const id of by("C")) expect(TIER_C[id]).toBeDefined();
    for (const id of by("S")) expect(READ_S[id]).toBeDefined();
    for (const id of by("E")) expect(READ_E[id]).toBeDefined();
    expect(recount().rows.filter((x) => x.needs.some((n) => n.need === "3D" || n.need === "S" || n.need === "E" || n.need === "C-CYL"))).toEqual([]);
  });

  it("a row is fully only when every need is built; envelope overrides need nothing", () => {
    beforeRound20Lanes(() => {
    const row = (id: string) => MECHANISMS.find((m) => m.id === id)!;
    expect(statusOf(row("M013")).status).toBe("fully"); // accordion patio door: CHAIN + ROLL
    expect(statusOf(row("M351")).missing).toEqual([]); // disk cam, spring-held follower: CAM-FORCE built (round 20)
    expect(statusOf(row("M246")).missing.sort()).toEqual(["3D-S3", "DOF3+"]); // six-axis arm
    expect(statusOf(row("M204")).status).toBe("fully"); // ball check: S read as planar
    expect(needsNow(row("M204"))).toEqual([{ need: "S-PLANAR", basis: "judgement", why: "pair S, read as planar (readings.ts)" }]);
    expect(needsNow(row("M006"))).toEqual([]); // envelope override
    expect(needsNow(row("M140"))).toEqual([{ need: "VEHICLE", basis: "judgement", why: "vehicle row" }]);
    expect(needsNow(row("M140"), { judgement: false }).map((n) => n.need)).toContain("S");
    // With nothing built every row with needs is "not".
    expect(recount({ built: [] }).totals.partly).toBe(0);
    });
  });

  it("every built need names its commit, and the hand lists name real rows", () => {
    expect([...BUILT].sort()).toEqual(["3D-K", "3D-M", "3D-M-CAM", "3D-W", "CAM", "CAM-FORCE", "CHAIN", "CONTACT-ROW", "DOF2", "E-PLANAR", "ELASTIC-DECLARED", "ELASTIC-PHYSICS", "FLEX", "GEAR", "H", "PAVE-CHAIN", "ROLL", "ROW-DECLARED", "ROW-PROOF", "S-PLANAR", "SPATIAL-ROW", "STEER-PROGRAM", "VEHICLE", "WRAP"]);
    for (const n of BUILT) expect(NEEDS[n].built).toMatch(/^[0-9a-f]{8}/);
    const ids = new Set(MECHANISMS.map((m) => m.id));
    for (const id of [...Object.keys(PAVED_CHAIN), ...Object.keys(CAM_CROSSED), ...Object.keys(CAM_HELD_COVERED), ...Object.keys(JUDGED_3D), ...Object.keys(JUDGED_ELASTIC), ...Object.keys(JUDGED_VEHICLE), ...Object.keys(TIER_3D), ...Object.keys(TIER_C), ...Object.keys(READ_S), ...Object.keys(READ_E), ...Object.keys(SPATIAL_COVERED), ...Object.keys(STEER_COVERED)]) expect(ids.has(id)).toBe(true);
    const all: Need[] = Object.keys(NEEDS) as Need[];
    // Rows covered on declared data stay declared however much is built: that basis is a datasheet, not a proof
    // (round 25 adds M253, whose pads are declared linear springs; round 26 adds M029, M319, M356 on declared laws).
    expect(recount({ built: all }).totals).toEqual({ fully: 348, declared: 12, partly: 0, not: 0 });
  });
});
