// Bookcases: leaf weight and centre of mass, the tip-over arithmetic (top-track reaction), and the leaf part type.
import { leafMass, leafPartType, option1Leaf, optionAv2, pivotHeadLb, stopLiftG, tipCheck, TIP_LOADS, bookFeet, mm } from "../bookcases";

const leaf = option1Leaf("T", {});
const load = (pullLb: number, pullAt: number, hangLb = 0, hangAt = 0) => ({ name: "t", pullLb, pullAt, hangLb, hangAt });

describe("leaf weight", () => {
  it("adds the books per foot of shelf to the carcass and hardware", () => {
    const full = leafMass(leaf, "high"), low = leafMass(leaf, "low"), empty = leafMass(leaf, "empty");
    const feet = bookFeet(leaf);
    expect(feet).toBeCloseTo(7 * 27 / 12, 2); // 7 book shelves, 27 in inside
    expect(full.lb - empty.lb).toBeCloseTo(25 * feet, 0);
    expect(low.lb - empty.lb).toBeCloseTo(20 * feet, 0);
    expect(full.parts.reduce((a, p) => a + p.lb, 0)).toBeCloseTo(full.lb, 0);
    expect(full.z).toBeGreaterThan(30); expect(full.z).toBeLessThan(55); // books spread up a tall leaf
  });
  it("a TV leaf carries fewer books but a forward centre of mass", () => {
    const tv = option1Leaf("TV", { tv: true }), a = leafMass(tv, "empty"), b = leafMass(leaf, "empty");
    expect(tv.shelves.length).toBeLessThan(leaf.shelves.length);
    expect(a.x).toBeGreaterThan(b.x);
  });
});

describe("tip check", () => {
  it("matches a hand calculation: 100 lb, CoM 6 in from the back, 50 lb pull at 80 in", () => {
    const t = tipCheck(leaf, { lb: 100, x: 6, z: 40, parts: [] }, load(50, 80));
    // front wheel line 12 − 1 − 0.625 = 10.375 in; restore 100 × 4.375 = 437.5; overturn 4000; guide at 88.75 in
    expect(t.restoreInLb).toBe(438); expect(t.overturnInLb).toBe(4000);
    expect(t.tipsWithoutTrack).toBe(true);
    expect(t.trackReactionLb).toBeCloseTo((4000 - 437.5) / 88.75, 1);
    expect(t.backWheelsLb).toBe(0); expect(t.frontWheelsLb).toBe(100);
  });
  it("needs no track when the leaf's own weight holds it, and shares the load between the wheel pairs", () => {
    const t = tipCheck(leaf, { lb: 500, x: 6, z: 40, parts: [] }, load(10, 80));
    expect(t.tipsWithoutTrack).toBe(false); expect(t.trackReactionLb).toBe(0);
    expect(t.frontWheelsLb + t.backWheelsLb).toBeCloseTo(500, 1);
    expect(t.backWheelsLb).toBeCloseTo((500 * 4.375 - 800) / 8.75, 1);
  });
  it("a child's weight hung beyond the front wheels overturns; inside them it steadies", () => {
    const m = { lb: 200, x: 6, z: 40, parts: [] };
    expect(tipCheck(leaf, m, load(0, 0, 60, 12)).overturnInLb).toBeGreaterThan(0);
    expect(tipCheck(leaf, m, load(0, 0, 60, 6)).overturnInLb).toBeLessThan(0);
  });
  it("the empty leaf is the worst case for the top track", () => {
    const [pull] = TIP_LOADS(leaf);
    expect(tipCheck(leaf, leafMass(leaf, "empty"), pull).trackReactionLb).toBeGreaterThan(tipCheck(leaf, leafMass(leaf, "high"), pull).trackReactionLb);
  });
  it("stop deceleration and pivot head load", () => {
    expect(stopLiftG(leaf, { lb: 500, x: 6, z: 40, parts: [] })).toBeCloseTo(((28.5 - 2 - 2) / 2) / 40, 2);
    expect(pivotHeadLb({ lb: 250, x: 0, z: 0, parts: [] }, 12, 84)).toBeCloseTo(250 * 12 / 84, 1);
  });
});

describe("leaf part type", () => {
  it("is plain boxes Moves can read, with pins above the carcass and wheels just over the rail", () => {
    const t = leafPartType(leaf, { floorZ: 12.7, railTop: 19.05 }) as any;
    expect(t.geometry.every((g: any) => g.kind === "box")).toBe(true);
    expect(t.symbol.length).toBe(t.geometry.length);
    const top = Math.max(...t.geometry.map((g: any) => g.center[2] + g.size[2] / 2));
    expect(top).toBeCloseTo(12.7 + mm(88 + 1.5), 1); // pins rise 1.5 in over the 88 in carcass
    const low = Math.min(...t.geometry.map((g: any) => g.center[2] - g.size[2] / 2));
    expect(low).toBeCloseTo(19.05 + mm(0.02), 1);
  });
  it("a pivot leaf has its origin at the pivot corner", () => {
    const s = { ...option1Leaf("P", { depth: 9 }), width: 23.5 };
    const t = leafPartType(s, { floorZ: 0, pivot: { x: 4.5, y: -11.75 } }) as any;
    const xs = t.geometry.flatMap((g: any) => [g.center[0] - g.size[0] / 2, g.center[0] + g.size[0] / 2]);
    const ys = t.geometry.flatMap((g: any) => [g.center[1] - g.size[1] / 2, g.center[1] + g.size[1] / 2]);
    expect(Math.max(...xs)).toBeCloseTo(0, 0); expect(Math.min(...ys)).toBeCloseTo(0, 0);
  });
  describe("proof v2 (option A maxed out on the taped walls)", () => {
    const L = optionAv2({ openingWidth: 48, cornerToJamb: 56 });
    it("sizes each leaf to its wall: ½ in back from the jamb, 1 in short of the corner", () => {
      expect(L.corner).toBe(80);
      expect(L.tvLeaf.width).toBe(54.5); // 80 − 1 − 24.5
      expect(L.tvParked - L.tvLeaf.width / 2).toBe(-79);
      expect(L.tvParked + L.tvLeaf.width / 2).toBe(-24.5);
      expect(L.bookLeaf.width).toBe(51.25); // 79 − (27.25 + ½)
    });
    it("closes with the TV leaf centred on the opening, so the TV is dead centre, and it laps both casings", () => {
      expect(L.tvClosed).toBe(0);
      expect(L.tvLeaf.tvOffset).toBe(0);
      expect(L.tvClosed - L.tvLeaf.width / 2).toBeLessThan(-24 - 2.75); // covers the street-side casing
      expect(L.bookParked - L.bookLeaf.width / 2 - (L.tvClosed + L.tvLeaf.width / 2)).toBeCloseTo(0.5, 5); // meeting gap
    });
    it("v2b, on the 52 in opening: the TV leaf stays 54½ and still closes the opening centred; the book leaf grows", () => {
      const B = optionAv2({ openingWidth: 52, cornerToJamb: 56 });
      expect(B.corner).toBe(82);
      expect(B.tvLeaf.width).toBe(54.5);
      expect(B.bookLeaf.width).toBe(53.25);
      expect(B.tvClosed - B.tvLeaf.width / 2).toBeLessThan(-26); // past the jamb, onto the casing
      expect(B.tvClosed - B.tvParked).toBe(53.75);
    });
    it("the book leaf slides across to stop ½ in off the parked TV leaf", () => {
      expect(L.bookClosed - L.bookLeaf.width / 2 - (L.tvParked + L.tvLeaf.width / 2)).toBeCloseTo(0.5, 5);
    });
    it("a divider and six wheels on the long leaves; the divider comes off the book run", () => {
      const t = leafPartType(L.bookLeaf, { floorZ: 0 }) as any;
      const wheels = t.geometry.filter((g: any) => g.material === "architecture.charcoal_metal" && Math.abs(g.size[2] - mm(3)) < 0.01 && Math.abs(g.size[1] - mm(3)) < 0.01);
      expect(wheels.length).toBe(6);
      expect(bookFeet(L.bookLeaf)).toBeCloseTo(7 * (51.25 - 1.5 - 0.75) / 12, 2);
      expect(leafMass(L.bookLeaf, "high").parts.find(p => p.name === "dividers")!.lb).toBeGreaterThan(0);
    });
  });
});
