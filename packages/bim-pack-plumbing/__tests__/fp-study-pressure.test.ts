/** @jest-environment node */
import { asRevision, commandSchema, DEFAULT_SETTINGS, executeCommand, type ModelState } from "@permitzip/bim-kernel";
import { sampleMarket, sampleMarketLoadPointCommand, SAMPLE_MARKET_CW } from "../../bim-kernel/__tests__/fixtures/sample-market";
import { pipeSystemAnalysisOf, pipeSystemReport, pipeSystemReportOf } from "../src";

function apply(model: ModelState, command: unknown): ModelState {
  const cmd = commandSchema.parse(command);
  const result = executeCommand(model, cmd);
  if (!result.ok) throw Error(cmd.type + ": " + result.error.message);
  return { ...result.model, revision: asRevision(model.revision + 1) };
}

function market(): ModelState {
  let model: ModelState = { modelId: "study-valve", revision: asRevision(0), elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const build = sampleMarket();
  for (const command of build.setup) model = apply(model, command);
  model = apply(model, sampleMarketLoadPointCommand(build.points));
  model = apply(model, { type: "set_system_design", systemId: SAMPLE_MARKET_CW.id,
    design: { pipe: { supplyPressurePsi: 60, minFixturePressurePsi: 15 } } });
  model = apply(model, { type: "create_group", groupId: "service", name: "Water service" });
  return apply(model, { type: "assign_elements_to_group", ids: ["cw-s1"], groupId: "service" });
}

function place(model: ModelState, family: string, segmentId = "cw-s1") {
  return apply(model, { type: "place_run_accessory", accessoryId: "valve", segmentId, atMm: 500, family });
}

describe("generic pressure reports on inline water study valves", () => {
  const baseline = market();
  const system = SAMPLE_MARKET_CW.id;
  const plain = pipeSystemReport(baseline, system);
  const demand = pipeSystemAnalysisOf(baseline.elements, system)!;

  it("calculates the original loaded system and retains ordinary valve families", () => {
    expect(plain?.kind).toBe("water");
    if (plain?.kind !== "water") throw Error("Expected original water report");
    expect(plain.peakGpm).toBeGreaterThan(0);
    expect(plain.supplyPsi).toBe(60);
    expect(Number.isFinite(plain.critical?.pressure)).toBe(true);
    expect(demand.own?.size).toBeGreaterThan(0);
    expect(demand.groupIds).toContain("service");
    expect(demand.alsoRead).toContain("service");
    for (const family of ["pipe.valve.ball", "pipe.valve.gate"]) {
      const model = place(baseline, family);
      const report = pipeSystemReport(model, system);
      expect(report?.kind).toBe("water");
      expect(report?.memberIds).toContain("valve");
      const rated = apply(model, { type: "set_fitting_coefficient", fittingId: "valve", role: "body", c: 2, by: "QA", at: "2026-01-01T00:00:00Z" });
      expect(pipeSystemReport(rated, system)?.kind).toBe("water");
    }
  });

  for (const family of ["pipe.valve.study_ball", "pipe.valve.study_gate"]) {
    for (const state of ["unknown", "open", "closed"]) {
      it.each([false, true])(`${family} ${state}, authored K=%s`, override => {
        let model = place(baseline, family);
        if (state !== "unknown") model = apply(model, { type: "swap_fitting", fittingId: "valve", family, params: { valve_state: state } });
        if (override) model = apply(model, { type: "set_fitting_coefficient", fittingId: "valve", role: "body", c: 2, by: "QA", at: "2026-01-01T00:00:00Z" });
        model = JSON.parse(JSON.stringify(model));
        const valve = model.elements.valve;
        if (valve?.kind !== "run_fitting") throw Error("Missing accessory");
        expect(valve.host?.segmentId).toBe("cw-s1");
        expect(valve.ports).toEqual([]);
        expect(valve.params?.valve_state).toBe(state);
        expect(valve.coefficientOverride?.c).toBe(override ? 2 : undefined);
        const report = pipeSystemReport(model, system);
        expect(report).toMatchObject({ kind: "not_calculated", reason: expect.stringMatching(/generic water pressure reports do not model study valve position/i) });
        expect(report?.memberIds).toContain("valve");
        expect(report).not.toHaveProperty("critical");
        expect(report).not.toHaveProperty("segments");
        expect(report).not.toHaveProperty("pass");
        expect(pipeSystemReportOf(model.elements, system)).toEqual(report);
        const analysis = pipeSystemAnalysisOf(model.elements, system)!;
        expect(analysis.own).toEqual(demand.own);
        expect(analysis.groupIds).toEqual(demand.groupIds);
        expect(analysis.alsoRead).toEqual(demand.alsoRead);
        const restored = apply(model, { type: "delete_elements", ids: ["valve"], policy: "disconnect" });
        expect(pipeSystemReport(restored, system)).toEqual(plain);
      });
    }
  }

  it("limits the refusal to the connected component and preserves unrelated systems", () => {
    const isolated = apply(baseline, { type: "route_run", idPrefix: "remote", system: SAMPLE_MARKET_CW,
      levelId: "lvl-1", domain: "pipe", elevationMm: 2200, size: { shape: "pipe", material: "copper", nominalMm: 25.4 },
      points: [{ x: 0, y: -30000 }, { x: 3000, y: -30000 }] });
    const model = place(isolated, "pipe.valve.study_ball", "remote-s1");
    expect(pipeSystemReport(model, system, { hint: "remote-s1" })?.kind).toBe("not_calculated");
    expect(pipeSystemReport(model, system, { hint: "cw-s1" })).toEqual(plain);
    for (const other of ["sys-hw", "sys-san"]) {
      const original = pipeSystemReport(baseline, other);
      expect(original?.kind).toBe(other === "sys-san" ? "drainage" : "water");
      expect(pipeSystemReport(model, other)).toEqual(original);
    }
  });
});
