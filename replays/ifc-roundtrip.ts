import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { importIfc } from "@permitzip/bim-ifc";
import { DEFAULT_SETTINGS, asRevision, executeCommand, landImport, type BimElement, type ModelState, type PortRef } from "@permitzip/bim-kernel";

installFirstPartyAddOns();
const dir = process.argv[2];
assert.ok(dir, "Supply the directory holding the two CLI IFC exports.");

function importAndLand(name: string, disciplines: string[]) {
  const model: ModelState = { modelId: name + "-readback", revision: asRevision(0), elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const ifc = readFileSync(join(dir, name + ".ifc"), "utf8");
  const plan = importIfc(ifc, { model, sourceId: name, sourceKey: name, referenceId: "ref", label: name, disciplines });
  const landed = landImport(model, plan.records);
  assert.deepEqual(landed.dropped, []);
  assert.deepEqual(plan.report.notes, []);
  return { ifc, model: landed.model };
}

function ports(el: BimElement): Array<[string, PortRef | undefined]> {
  if (el.kind === "run_segment") return Object.entries(el.links);
  if (el.kind === "run_fitting") return el.ports.map((p) => [p.id, p.link]);
  if (el.kind === "part") return Object.entries(el.links ?? {});
  return [];
}

const roof = importAndLand("rooftop-unit", ["mechanical"]);
const roofElements = Object.values(roof.model.elements);
assert.equal([...roof.ifc.matchAll(/IFCRELCONNECTSPORTS\(/g)].length, 6);
assert.equal(roofElements.filter((el) => el.kind === "run_fitting" && el.fittingType === "elbow").length, 2);
assert.equal(roofElements.filter((el) => el.kind === "run_segment").length, 4);
let endpoints = 0;
for (const el of roofElements) {
  for (const [port, link] of ports(el)) {
    if (!link) continue;
    const peer = roof.model.elements[link.elementId];
    assert.ok(peer, link.elementId);
    assert.deepEqual(ports(peer).find(([key]) => key === link.port)?.[1], { elementId: el.id, port });
    endpoints++;
  }
}
assert.equal(endpoints, 12);
const unit = roofElements.find((el) => el.kind === "part" && el.mark === "RTU-1");
assert.ok(unit?.kind === "part");
assert.deepEqual(Object.keys(unit.links ?? {}).sort(), ["return", "supply"]);

const electrical = importAndLand("electrical-room", ["architecture", "electrical"]);
let edited = electrical.model;
const panel = Object.values(edited.elements).find((el) => el.kind === "part" && el.mark === "LP-1");
const circuits = Object.values(edited.elements).filter((el) => el.kind === "service_link");
assert.ok(panel?.kind === "part");
assert.deepEqual(circuits.map((el) => el.description).sort(), ["Bedroom receptacles", "Living room receptacles"]);
assert.deepEqual([...(panel.feeds ?? [])].sort(), circuits.map((el) => el.id).sort());
const edits = circuits.map((circuit) => {
  assert.equal(circuit.source.elementId, panel.id);
  const description = circuit.description + " (replay edit)";
  const result = executeCommand(edited, { type: "edit_service_link", linkId: circuit.id, description, electrical: { ratingA: 15 } });
  if (!result.ok) throw new Error(result.error.message);
  edited = result.model;
  const saved = edited.elements[circuit.id];
  assert.ok(saved?.kind === "service_link");
  assert.equal(saved.description, description);
  assert.equal(saved.electrical?.ratingA, 15);
  return { description: saved.description, ratingA: saved.electrical.ratingA, memberCount: saved.members.length };
});

console.log(JSON.stringify({ rooftopUnit: { ifcJoins: 6, reciprocalEndpoints: endpoints, importNotes: 0 }, electricalRoom: { panel: panel.mark, importNotes: 0, edits } }, null, 2));
