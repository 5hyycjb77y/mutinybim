import { readClassifiedElement } from "../elements/read";

it("keeps geometry approximation reasons in serialized model elements", () => {
  const source = {
    id: "wall-1",
    kind: "part",
    version: 0,
    authoredRev: {},
    typeId: "part-type",
    levelId: "level-1",
    position: { x: 0, y: 0 },
    offsetMm: 0,
    rotationDeg: 0,
    mark: "P-1",
    values: {},
    provenance: {
      source: "ifc-source/ifc-wall-1",
      geometryApproximation: { reasons: ["Thin horizontal slots up to 20 mm high were filled."] },
    },
  };

  const restored = readClassifiedElement(JSON.parse(JSON.stringify(source)));
  if (!restored.ok) throw new Error(restored.reason);
  expect(restored.element.provenance?.geometryApproximation?.reasons).toEqual(source.provenance.geometryApproximation.reasons);
  expect(readClassifiedElement({ ...source, provenance: { ...source.provenance, geometryApproximation: { reasons: [] } } }).ok).toBe(false);
});
