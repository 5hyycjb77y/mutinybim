/** @jest-environment node */
import { commandSchema, DEFAULT_SETTINGS, executeCommand, formatParam, parameterOfParamDef, paramStorageConversion, partTypeDefinitionSchema, partTypeIssues, PARTS_UNIT_CODES_FEATURE, withUpgradePolicy, type ModelState } from "@permitzip/bim-kernel";
import { electricalStarterTypes } from "../src/library/electrical";

const entries = electricalStarterTypes("test");
const ratings = [
  ["builtin:transformer-75kva@1", 75],
  ["builtin:transformer-45kva@1", 45],
  ["builtin:transformer-112_5kva@1", 112.5],
  ["builtin:generator-150kw-480@1", 187.5],
] as const;

describe("starter equipment power units", () => {
  it.each(ratings)("reads %s capacity as apparent power without rescaling its stored value", (id, rating) => {
    const definition = entries.find((entry) => entry.id === id)?.definition;
    expect(definition).toBeDefined();
    if (!definition) throw new Error(`Missing starter type ${id}`);
    const parameter = definition.typeParams.find((p) => p.name === "kva");
    expect(parameter).toBeDefined();
    if (!parameter) throw new Error(`Missing apparent power for ${id}`);

    expect(partTypeDefinitionSchema.safeParse(definition).success).toBe(true);
    expect(partTypeIssues(definition)).toEqual([]);
    expect(definition.typeValues.kva).toBe(rating);
    expect(parameterOfParamDef(parameter, "type")).toMatchObject({
      valueType: "quantity", kind: "power_apparent", unit: "kVA", storedUnit: "kVA",
    });
    expect(formatParam(parameter, 12.5)).toBe("12.5 kVA");
    expect(paramStorageConversion(parameter)?.toSI(rating)).toBe(rating * 1000);
  });

  it("keeps the generator's separate real-power rating in kW", () => {
    const generator = entries.find((entry) => entry.id === "builtin:generator-150kw-480@1")?.definition;
    const parameter = generator?.typeParams.find((p) => p.name === "kw");
    expect(parameter).toBeDefined();
    if (!parameter) throw new Error("Missing generator real power");
    expect(generator?.typeValues.kw).toBe(150);
    expect(parameterOfParamDef(parameter, "type")).toMatchObject({ kind: "power_real", unit: "kW", storedUnit: "kW" });
    expect(formatParam(parameter, 150)).toBe("150 kW");
  });

  it.each(ratings)("places %s when peers read canonical units and refuses an older peer", (id) => {
    const empty: ModelState = { modelId: "power-units", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
    const ground = executeCommand(empty, commandSchema.parse({ type: "create_level", levelId: "ground", name: "Ground", elevationMm: 0 }));
    if (!ground.ok) throw new Error(ground.error.message);
    const command = commandSchema.parse({
      type: "place_part", partId: "equipment", typeId: id,
      partType: entries.find((entry) => entry.id === id)?.definition,
      levelId: "ground", position: { x: 0, y: 0 },
    });
    const older = withUpgradePolicy(() => false, () => executeCommand(ground.model, command));
    expect(older.ok).toBe(false);
    if (!older.ok) expect(older.error.message).toContain("original part unit names");
    const current = withUpgradePolicy((feature) => feature === PARTS_UNIT_CODES_FEATURE, () => executeCommand(ground.model, command));
    expect(current.ok).toBe(true);
  });
});
