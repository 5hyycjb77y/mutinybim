import { building, units } from "@permitzip/bim-script";

describe("building.normalizeOutline", () => {
  it("accepts length measures and labels its returned coordinates in millimetres", () => {
    const result = building.normalizeOutline(
      [
        { x: units.m(0), y: units.m(0) },
        { x: units.m(4), y: units.m(0) },
        { x: units.m(4), y: units.m(3) },
        { x: units.m(0), y: units.m(3) },
      ],
      units.mm(1),
    );

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.warning);
    expect(result.units).toBe("mm");
    expect(result.outer).toHaveLength(4);
    expect(result.warning).toBeNull();
  });

  it("returns a warning when it cannot recover a usable ring", () => {
    const result = building.normalizeOutline(
      [
        { x: units.mm(0), y: units.mm(0) },
        { x: units.mm(1), y: units.mm(1) },
      ],
      units.mm(1),
    );

    expect(result).toEqual({
      ok: false,
      warning: expect.stringContaining("Keep the raw walk"),
    });
  });

  it("returns enclosed holes as separate rings", () => {
    const walk = [
      [0, 0], [9000, 0], [9000, 9000], [0, 9000], [3000, 9000],
      [3000, 6000], [6000, 6000], [6000, 3000], [3000, 3000],
      [3000, 6000], [3000, 9000], [0, 9000],
    ].map(([x, y]) => ({ x: units.mm(x!), y: units.mm(y!) }));

    const result = building.normalizeOutline(walk, units.mm(1));

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.warning);
    expect(result.holes).toHaveLength(1);
    expect(result.holes[0]).toHaveLength(4);
  });

  it("reports a warning for a non-positive normalization tolerance", () => {
    const result = building.normalizeOutline(
      [
        { x: units.mm(0), y: units.mm(0) },
        { x: units.mm(1000), y: units.mm(0) },
        { x: units.mm(0), y: units.mm(1000) },
      ],
      units.mm(0),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.warning).toContain("Keep the raw walk");
  });
});
