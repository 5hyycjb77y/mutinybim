// The Shower sheet and the rough price: the sheet carries every choice and check but never money.
import { BATH, ENSUITE } from "./shower-sites";
import { derive, DEFAULTS } from "../shower";
import { sheetData, sheetHtml, assertNoMoney } from "../shower-sheet";
import { showerRough } from "../shower-price";
import { showerPlanSvg, showerElevationSvg } from "../shower-draw";

const name = (id: string) => id.replace(/^architecture\./, "").replace(/_/g, " ");

describe("the Shower sheet", () => {
  test("carries the plan, the elevation, the choices and the checks, and no money", () => {
    const d = derive(DEFAULTS.ensuite, ENSUITE), html = sheetHtml(sheetData(DEFAULTS.ensuite, d, ENSUITE, name));
    expect(html).toMatch(/519 Chester · Shower sheet · Ensuite/);
    expect(html).toMatch(/<svg[^>]*class="sh"/);
    expect(html).toMatch(/window sits inside the shower/);
    expect(html).toMatch(/Trap<\/th><td>1 ½ in at least/);
    expect(html).not.toMatch(/\$\s?\d/);
    expect(html).not.toMatch(/58\.\d|Primary bedroom|latitude/i);
  });
  test("the money guard refuses a price field and a dollar figure, as the earlier configurator's did", () => {
    const data = sheetData(DEFAULTS.bath, derive(DEFAULTS.bath, BATH), BATH, name);
    expect(() => sheetHtml({ ...data, price: 7650 } as any)).toThrow(/no prices: refused the "price" field/);
    expect(() => sheetHtml({ ...data, notes: [...data.notes, "About $7,650 installed"] })).toThrow(/dollar figure/);
    expect(() => assertNoMoney({ choices: [["Glass", "Slider"]], roughCost: { low: 1 } })).toThrow(/roughCost/);
    expect(() => assertNoMoney(data)).not.toThrow();
  });
});

describe("the rough price", () => {
  test("goes up with more and dearer, and lists where it comes from", () => {
    const base = showerRough(DEFAULTS.bath, derive(DEFAULTS.bath, BATH));
    const big = { ...DEFAULTS.bath, layout: "shower" as const, w: 72, d: 36, glass: "fixed" as const, glassIn: 30, bench: "end" as const, threshold: "curbless" as const, drain: "linear-wet" as const, water: { rain: true, hand: true, sprays: 4 as const, together: true }, finish: { ...DEFAULTS.bath.finish, wall: "architecture.marble_carrara", tile: "slab", metal: "brass" } };
    const dd = derive(big, BATH); expect(dd.ok).toBe(true);
    const lux = showerRough(big, dd);
    expect(lux.low).toBeGreaterThan(base.high);
    expect(lux.lines.map(l => l.what).join("|")).toMatch(/Take the tub out.*Cut and drop the slab.*Built-in seat/);
    expect(base.lines[0].what).toBe("Reglaze or replace the tub");
  });
});

describe("the drawings", () => {
  test("the plan draws the glass handle where the glass ends, and the elevation the ceiling", () => {
    const ds = { ...DEFAULTS.bath, layout: "shower" as const, w: 60, d: 34, glassIn: 30 };
    const svg = showerPlanSvg(ds, derive(ds, BATH), BATH, { handle: true });
    expect(svg).toMatch(/<circle cx="30\.00" cy="32\.00" r="2\.6" class="handle" data-handle="1"\/>/);
    expect(svg).toMatch(/way in 30 in/);
    expect(showerElevationSvg(ds, derive(ds, BATH))).toMatch(/8 ft ceiling/);
  });
});
