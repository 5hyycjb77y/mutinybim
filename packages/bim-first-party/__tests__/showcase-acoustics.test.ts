/** @jest-environment node */
import { measure, measureIn } from "@permitzip/bim-units";
import {
  buildSheetSceneFor, evaluateScheduleV2, executeCommand, fieldProviderRegistry, libraryRowsOf, resolveGeometry, sceneToSvg, withUpgradePolicy,
  type Command, type ModelState,
} from "@permitzip/bim-kernel";
import { buildRowSet, validateScheduleDefinition } from "@permitzip/bim-kernel/schedules";
import { acousticPanel, listeningMap, compareListeningMaps, roomResponse, previewImpulse, exchangeTreatment, reflectionPaths, ADDON_UI, treatmentTakeoff, TREATMENT_SCHEDULE, type AcousticReport } from "@permitzip/bim-pack-architecture";
import { createShowcaseDemoModel } from "../src/seed";

const model = createShowcaseDemoModel("showcase-acoustics");
const ids = ["W01", "W02", "W03", "W04", "W05", "C01", "C02"].map((mark) => "ac-201-" + mark);
const first = "ac-201-W01";
const stock = (m: ModelState) => treatmentTakeoff(m.elements, ids);
const sheet = (m: ModelState) => sceneToSvg(buildSheetSceneFor(m, "sheet-a107", { projectName: "Showcase" }));
function edit(command: Command, m = model) {
  const r = withUpgradePolicy(() => true, () => executeCommand(m, command));
  if (!r.ok) throw new Error(r.error.message);
  return r.model;
}
function body(m: ModelState, id: string) {
  const part = m.elements[id];
  if (part?.kind !== "part") throw new Error(id);
  const type = m.elements[part.typeId];
  if (type?.kind !== "part_type") throw new Error(part.typeId);
  return resolveGeometry(type.definition, part.values)[0];
}

it("offers a native Architecture template in New schedule and lists only treatment panels", () => {
  const key = "acoustic_treatment";
  const item = libraryRowsOf().find((g) => g.packId === "architecture")?.rows
    .find((r) => r.section === "scheduleTemplates" && r.item.key === key)?.item;
  expect(item).toMatchObject({ name: TREATMENT_SCHEDULE.name, definition: TREATMENT_SCHEDULE });
  expect(ADDON_UI.scheduleTemplates).toContainEqual({ key, name: TREATMENT_SCHEDULE.name });
  const ctx = { viewId: "view-acoustic-treatment", revision: model.revision, registry: fieldProviderRegistry() };
  expect(validateScheduleDefinition(model, TREATMENT_SCHEDULE, ctx)).toEqual([]);
  const result = evaluateScheduleV2(buildRowSet(model, TREATMENT_SCHEDULE, ctx), TREATMENT_SCHEDULE);
  expect(result.elementIds.flat().sort()).toEqual([...ids].sort());
});

it("changes one mounted face and the printed schedule, preserving the shell, stock, neighbour and prior packet", () => {
  const before = stock(model);
  const page = sheet(model);
  expect(page.match(/Assumed/g)).toHaveLength(4);
  expect(before.faceArea).toEqual(measure("area", 5.04, "m2"));
  expect(body(model, first)).toMatchObject({ center: [0, 50, 600], size: [600, 50, 1200] });
  const moved = edit({ type: "set_parameters", id: first, scope: "instance", values: { ac_gap: 75 } });
  expect(body(moved, first)).toMatchObject({ center: [0, 100, 600] });
  expect(moved.elements["w-l2-wet"]).toEqual(model.elements["w-l2-wet"]);
  expect(stock(moved).cuts).toEqual(before.cuts);
  expect(stock(moved).rows[0]).toMatchObject({ basis: "Not proven / no match", bands: null, mountId: "w-l2-wet" });
  expect(stock(moved).rows.slice(1)).toEqual(before.rows.slice(1));
  expect(sheet(moved).match(/Assumed/g)).toHaveLength(3);
  expect(sheet(model)).toBe(page);
  expect(stock(JSON.parse(JSON.stringify(moved)))).toEqual(stock(moved));
  expect(stock(edit({ type: "set_parameters", id: first, scope: "instance", values: { ac_gap: 25 } }, moved))).toEqual(before);
});

it("changes the BOM in place and retains the selected wall and backing", () => {
  const changed = edit({ type: "set_part_type", partIds: ["ac-201-W02"], typeId: "demo.ac.fabric" });
  expect(stock(changed).rows[1]).toMatchObject({ id: "ac-201-W02", mark: "W02", mountId: "w-l2-wet", backing: "Board", gapMm: 25, basis: "Assumed" });
  expect(stock(changed).cuts.map((c) => c.count)).toEqual([4, 1, 2]);
  expect(treatmentTakeoff(changed.elements, [...ids, first]).faceArea).toEqual(measure("area", 5.04, "m2"));
  expect(() => treatmentTakeoff(changed.elements, ["missing"])).toThrow("missing");
  expect(() => treatmentTakeoff(changed.elements, ["tbl-conf-l2"])).toThrow("tbl-conf-l2");
});

it("hangs a cloud below the plane and refuses an incompatible wall type", () => {
  expect(body(model, "ac-201-C01")).toMatchObject({ center: [0, 0, -105], size: [600, 1200, 50] });
  const changed = edit({ type: "set_part_type", partIds: ["ac-201-C01"], typeId: "demo.ac.fabric" });
  expect(stock(changed).rows[5]).toMatchObject({ basis: "Not proven / mount", bands: null });
});

const lab: AcousticReport = {
  source: "Synthetic lab", revision: "A", basis: "lab", product: "Fabric 50", role: "absorber", mount: "wall",
  thicknessMm: 50, gapMm: 25, backing: "Board", bands: [0, 0.3, 0.5, 0.8, 1.01, 1],
};
function withSources(reports: AcousticReport[]) {
  return edit({ type: "set_parameters", scope: "type", id: first, values: { ac_reports: JSON.stringify(reports) } });
}
it("retains both conflicting reports, never fills a missing band or clips a reported coefficient", () => {
  expect(stock(withSources([lab])).rows[0]).toMatchObject({ basis: "Source match", bands: lab.bands });
  const other: AcousticReport = { ...lab, source: "Synthetic catalog", basis: "catalog", bands: [0, 0.3, 0.6, 0.8, 1.01, 1] };
  for (const reports of [[lab, other], [other, lab]]) {
    expect(stock(withSources(reports)).rows[0]).toMatchObject({ basis: "Not proven / conflict", bands: null, reports });
  }
  expect(stock(withSources([{ ...lab, bands: [0, 0.3, null, 0.8, 1.01, 1] }])).rows[0]).toMatchObject({ basis: "Not proven / bands", bands: null });
  expect(stock(withSources([lab, { ...other, gapMm: 75 }])).rows[0]?.bands).toEqual(lab.bands);
  const panel = { product: "Liner", role: "absorber", mount: "wall", width: measure("length", 2, "ft"),
    length: measure("length", 4, "ft"), thickness: measure("length", 50, "mm") } as const;
  expect(acousticPanel(panel).typeValues).toMatchObject({ ac_width: 609.6, ac_length: 1219.2 });
  expect(() => acousticPanel({ ...panel, width: measure("area", 2, "m2") })).toThrow();
});

it("keeps a missing gap distinct from an explicit flush mount, and rechecks backing and type edits", () => {
  const flush = withSources([{ ...lab, gapMm: 0 }]);
  const update = (gap: number | null) => stock(edit({ type: "set_parameters", id: first, scope: "instance", values: { ac_gap: gap } }, flush)).rows[0];
  expect(update(null)).toMatchObject({ gapMm: null, bands: null, basis: "Not proven / inputs" });
  expect(update(0)?.bands).toEqual(lab.bands);
  const changes: Command[] = [
    { type: "set_parameters", scope: "instance", id: first, values: { ac_backing: "Masonry" } },
    { type: "set_parameters", scope: "type", id: first, values: { ac_thickness: 60 } },
    { type: "set_parameters", scope: "type", id: first, values: { ac_reports: "{" } },
    { type: "set_parameters", scope: "instance", id: first, mount: "turned_over" },
  ];
  for (const command of changes) {
    expect(stock(edit(command)).rows[0]?.bands).toBeNull();
  }
});

const listener = "seat-201-S4";
const study = { speakerId: "seat-201-S1", listenerId: listener, height: measure("length", 1.2, "m"), panelIds: ids };
function trace(m: ModelState, speakerId = study.speakerId, listenerId = listener) {
  const result = reflectionPaths(m, { ...study, speakerId, listenerId });
  if (result.status !== "Geometry only") throw new Error(result.reason);
  return result;
}

it("matches the image point by hand, keeps the cloud seam open and changes only the struck finish", () => {
  const start = trace(model);
  const hit = start.reflections[0]!;
  // S1=(1913,1998), S4=(3573,4098). Wall face y=6401 - 203/2 - 25 - 50.
  const dy = 6224.5 - 1998 + 6224.5 - 4098;
  expect(measureIn(start.direct.length, "mm")).toBeCloseTo(Math.hypot(1660, 2100), 6);
  expect(start.reflections).toHaveLength(1);
  expect(hit).toMatchObject({ mark: "W03", role: "absorber", evidence: "Assumed", blockedBy: [] });
  expect(hit.hitMm.x).toBeCloseTo(1913 + 1660 * (6224.5 - 1998) / dy, 6);
  expect(hit.hitMm.y).toBeCloseTo(6224.5, 6);
  expect(measureIn(hit.length, "mm")).toBeCloseTo(Math.hypot(1660, dy), 6);
  const swap = edit({ type: "batch_edits", commands: exchangeTreatment(model, ids[2]!, ids[3]!), label: "Swap" });
  const replay = trace(JSON.parse(JSON.stringify(swap)));
  expect(replay.reflections[0]).toEqual({ ...hit, role: "reflector", product: "Oak face", evidence: "Assumed" });
  expect(stock(swap).cuts).toEqual(stock(model).cuts);
  expect(swap.elements["w-l2-wet"]).toEqual(model.elements["w-l2-wet"]);
  expect(trace(model)).toEqual(start);
  expect(() => exchangeTreatment(model, ids[2]!, ids[5]!)).toThrow("same mounting");
});

it("updates both finite hits after moving one seat, retaining an unrelated pair", () => {
  const moved = edit({ type: "move_elements", ids: [listener], delta: { x: 300, y: 0 } });
  const { reflections } = trace(moved);
  expect(reflections.map((r) => r.mark)).toEqual(["C02", "W04"]);
  expect(reflections[0]).toMatchObject({ hitMm: { x: 2893, y: 3048, z: 6271 }, evidence: "Not proven / no match" });
  expect(trace(moved, "seat-201-S2", "seat-201-S5")).toEqual(trace(model, "seat-201-S2", "seat-201-S5"));
  expect(stock(moved)).toEqual(stock(model));
});

it("is reciprocal over all 30 ordered pairs and never reuses a missing part or implicit gap", () => {
  for (let i = 1; i <= 6; i++) for (let j = i + 1; j <= 6; j++) {
    const a = "seat-201-S" + i, b = "seat-201-S" + j;
    const left = trace(model, a, b), right = trace(model, b, a);
    expect(left.direct).toEqual(right.direct);
    expect(left.reflections.map((r) => r.mark)).toEqual(right.reflections.map((r) => r.mark));
    left.reflections.forEach((r, k) => {
      const other = right.reflections[k]!;
      expect(r.length.value).toBeCloseTo(other.length.value, 8);
      expect(r.hitMm.x).toBeCloseTo(other.hitMm.x, 6);
      expect(r.hitMm.y).toBeCloseTo(other.hitMm.y, 6);
    });
  }
  for (const change of [{ listenerId: "gone" }, { listenerId: study.speakerId }, { panelIds: ["missing"] }, { panelIds: [] }]) {
    expect(reflectionPaths(model, { ...study, ...change }).status).toBe("Not proven");
  }
  const missing = edit({ type: "set_parameters", id: first, scope: "instance", values: { ac_gap: null } });
  expect(reflectionPaths(missing, study).status).toBe("Not proven");
});

it("excludes rear-face hits and names the selected panel crossing a direct segment", () => {
  const moved = edit({ type: "move_elements", ids: ["seat-201-S6"], delta: { x: 0, y: 2500 } });
  const paths = trace(moved, "seat-201-S1", "seat-201-S6");
  expect(paths.direct.blockedBy).toEqual(["ac-201-W02"]);
  expect(paths.reflections.some((r) => r.mark.startsWith("W"))).toBe(false);
});

it("checks both bounce legs against other installed boxes, without blocking the direct line", () => {
  const obstruction = edit({ type: "set_parameters", id: "ac-201-W02", scope: "instance", values: { ac_gap: 3000 } });
  for (const result of [trace(obstruction), trace(obstruction, listener, study.speakerId)]) {
    expect(result.direct.blockedBy).toEqual([]);
    expect(result.reflections.find((r) => r.mark === "W03")?.blockedBy).toEqual(["ac-201-W02"]);
  }
});

it("keeps the same lengths after a quarter turn and rejects a stale mounting frame", () => {
  const elements = { ...model.elements };
  const wall = elements["w-l2-wet"];
  if (wall?.kind !== "wall") throw new Error("Missing host");
  const turn = (p: { x: number; y: number }) => ({ x: -p.y, y: p.x });
  elements[wall.id] = { ...wall, start: turn(wall.start), end: turn(wall.end) };
  const panelIds = ids.slice(0, 5);
  const spec = { ...study, panelIds };
  expect(reflectionPaths({ ...model, elements }, spec).status).toBe("Not proven");
  for (const id of [...panelIds, study.speakerId, listener]) {
    const p = elements[id];
    if (p?.kind !== "part") throw new Error("Missing placement");
    elements[id] = { ...p, position: turn(p.position), rotationDeg: p.rotationDeg + 90 };
  }
  const turned = reflectionPaths({ ...model, elements }, spec);
  if (turned.status !== "Geometry only") throw new Error(turned.reason);
  const hit = trace(model).reflections[0]!;
  expect(turned.reflections).toHaveLength(1);
  expect(turned.reflections[0]!.length.value).toBeCloseTo(hit.length.value, 8);
  expect(turned.reflections[0]!.hitMm.x).toBeCloseTo(-hit.hitMm.y, 6);
  expect(turned.reflections[0]!.hitMm.y).toBeCloseTo(hit.hitMm.x, 6);
});

function listening(m: ModelState, panelIds: string[] = ids) {
  const result = roomResponse(m, { ...study, panelIds });
  if (result.status !== "Simulation") throw new Error(result.reason);
  return result;
}

it("holds travel time and stock fixed while the simulated six-band pressure changes", () => {
  const a = listening(model);
  const swapped = edit({ type: "batch_edits", commands: exchangeTreatment(model, ids[2]!, ids[3]!), label: "Swap" });
  const b = listening(swapped);
  expect(b.setup).not.toBe(a.setup);
  expect(stock(swapped).cuts).toEqual(stock(model).cuts);
  const direct = Math.hypot(1660, 2100), path = Math.hypot(1660, 6353);
  expect(a.directMs).toBeCloseTo(direct / 343, 8);
  for (const [result, absorption] of [[a, 0.81], [b, 0.07]] as const) {
    expect(result.arrivals).toHaveLength(1);
    const hit = result.arrivals[0]!;
    expect(hit.delayMs).toBeCloseTo((path - direct) / 343, 8);
    expect(hit.gains?.[3]).toBeCloseTo(direct / path * Math.sqrt(1 - absorption), 8);
    const ir = previewImpulse(result, 24000)!;
    expect(ir[0]).toBe(0.5);
    expect(ir.indexOf(Math.max(...ir.subarray(1)))).toBe(272);
    expect(ir.reduce((a, b) => a + b, 0)).toBeCloseTo(0.5 * (1 + hit.gains![0]!), 6);
  }
  expect(listening(edit({ type: "batch_edits", label: "Restore", commands: exchangeTreatment(swapped, ids[2]!, ids[3]!) }, swapped))).toEqual(a);
});

it("ties file associations to the selected positions and installed scope, including non-hit panels", () => {
  const a = listening(model);
  expect(listening(JSON.parse(JSON.stringify(model)), [...ids].reverse())).toEqual(a);
  expect(listening({ ...model, modelId: "another model" }).setup).not.toBe(a.setup);
  expect(listening(edit({ type: "set_parameters", id: first, scope: "instance", values: { ac_gap: 75 } })).setup).not.toBe(a.setup);
  expect(listening(edit({ type: "move_elements", ids: [listener], delta: { x: 300, y: 0 } })).setup).not.toBe(a.setup);
  expect(listening(edit({ type: "move_elements", ids: ["seat-201-S2"], delta: { x: 30, y: 0 } }))).toEqual(a);
  expect(listening(model, ids.slice(1)).setup).not.toBe(a.setup);
  expect(roomResponse(model, { ...study, listenerId: "gone" }).status).toBe("Not proven");
});

it("never fills an unknown, conflicted or above-one coefficient, and refuses a blocked direct path", () => {
  for (const input of [[], [lab], [lab, { ...lab, bands: [0, 0, 0, 0, 0, 0] }]] as AcousticReport[][]) {
    const result = listening(withSources(input));
    expect(previewImpulse(result, 24000)).toBeNull();
    if (input.length === 1) {
      expect(result.arrivals[0]?.gains?.[4]).toBeNull();
      expect(result.arrivals[0]?.gains?.[5]).toBe(0);
    }
  }
  const obstructed = edit({ type: "move_elements", ids: ["seat-201-S6"], delta: { x: 0, y: 2500 } });
  expect(roomResponse(obstructed, { ...study, listenerId: "seat-201-S6" }).status).toBe("Not proven");
  const blocked = edit({ type: "set_parameters", id: "ac-201-W02", scope: "instance", values: { ac_gap: 3000 } });
  expect(listening(blocked).arrivals.some((r) => r.mark === "W03")).toBe(false);
});

const positions = Array.from({ length: 6 }, (_, i) => "seat-201-S" + (i + 1));
const seating = { seatIds: positions, panelIds: ids, height: study.height };
const mapA = listeningMap(model, seating);
it("checks each physical pair once, distinguishes the playback control from expired evidence, and preserves unknowns", () => {
  const swapped = edit({ type: "batch_edits", commands: exchangeTreatment(model, ids[2]!, ids[3]!), label: "Swap" });
  const mapB = listeningMap(swapped, { ...seating, seatIds: [...positions].reverse() });
  const result = compareListeningMaps(mapA, mapB);
  if (result.status !== "Compared") throw new Error(result.reason);
  expect(result.pairs).toHaveLength(15);
  expect(result.directions).toEqual({ changed: 16, same: 6, unknown: 8, seatChanged: 0 });
  for (const pair of result.pairs) {
    for (const [speakerId, listenerId] of [[pair.from, pair.to], [pair.to, pair.from]] as const) {
      const clips = [model, swapped].map((m) => {
        const r = roomResponse(m, { ...study, speakerId, listenerId });
        return r.status === "Simulation" ? previewImpulse(r, 24000) : null;
      });
      const [a, b] = clips;
      expect(pair.change).toBe(!a || !b ? "Not proven" : a.every((v, i) => v === b[i]) ? "Same" : "Changed");
    }
  }
  expect(compareListeningMaps(mapA, mapA)).toMatchObject({ directions: { same: 22, changed: 0, unknown: 8 } });
});
it("only retires directions involving a moved seat and refuses an invalid seat set", () => {
  const moved = edit({ type: "move_elements", ids: [listener], delta: { x: 300, y: 0 } });
  expect(compareListeningMaps(mapA, listeningMap(moved, seating))).toMatchObject({ directions: { seatChanged: 10, changed: 0 } });
  for (const seatIds of [[], [listener], [listener, listener], Array.from({ length: 9 }, (_, i) => String(i))]) {
    const invalid = listeningMap(model, { ...seating, seatIds });
    expect(compareListeningMaps(invalid, mapA).status).toBe("Not proven");
  }
  const missing = listeningMap(model, { ...seating, seatIds: [listener, "missing"] });
  expect(compareListeningMaps(mapA, missing)).toMatchObject({ directions: { unknown: 2 } });
});
