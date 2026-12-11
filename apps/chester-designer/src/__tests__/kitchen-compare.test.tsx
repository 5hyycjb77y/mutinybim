import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MutinyThemeProvider } from "@permitzip/bim-ui";
import { boot } from "../house";
import { KitchenCompareCard, mountKitchenCompare, unmountKitchenCompare } from "../kitchen-compare-card";
import { compareSavedKitchens } from "../kitchen-compare";
import { priceKitchen } from "../kitchen-model";
import { blankKitchen, demoKitchenOptions, movedWyeOption, noWyeOption } from "./kitchen-compare-fixture";

beforeAll(async () => { await boot(); });

test("reads each saved model, links the correct failures, and leaves the originals unchanged", () => {
  const options = demoKitchenOptions(), before = JSON.stringify(options);
  // All fixture snapshots have the same modelId and may have the same revision.
  // These results must never be looked up by just modelId, revision or part ID.
  const rows = compareSavedKitchens({ C: options.C, A: options.A, B: options.B });
  expect(rows.map(r => [r.slot, r.sinkBase])).toEqual([["A", "90 cm"], ["B", "100 cm"], ["C", "120 cm"]]);
  expect(rows.map(r => r.sinkWidth.state)).toEqual(["clash", "ok", "ok"]);
  expect(rows.map(r => r.wye.state)).toEqual(["ok", "clash", "ok"]);
  expect(rows.map(r => r.dishwasher.state)).toEqual(["clash", "ok", "ok"]);
  expect(rows[1].cabinetCount).toBe(3);
  expect(rows[1].runs).toEqual([{ id: "N", name: "Sink wall", length: 96 }, { id: "P", name: "Peninsula", length: 48 }]);
  expect(rows.every(r => r.thumbnail?.includes('class="piece"'))).toBe(true);
  expect(rows[0].thumbnail).not.toBe(rows[1].thumbnail);
  expect(priceKitchen(options.B!.state)?.total).toBeGreaterThan(0);
  expect(rows[1].rough).toMatch(/^About \$[\d,]+ USD$/);
  expect(compareSavedKitchens(movedWyeOption())[0]).toMatchObject({ sinkBase: "100 cm", wye: { state: "ok" } });
  expect(JSON.stringify(options)).toBe(before);
});

test("cannot label a missing modeled wye, unbuilt snapshots or missing prices as checked", () => {
  expect(compareSavedKitchens(noWyeOption())[0].wye.state).toBe("unknown");
  const [row] = compareSavedKitchens({ C: { note: "No saved kitchen", state: blankKitchen(), savedAt: "" } });
  expect(row).toMatchObject({ slot: "C", runs: [], sinkWidth: { state: "unknown" }, dishwasher: { state: "unknown" } });
  expect(row.rough).toBeUndefined();
  expect(row.cabinetCount).toBeUndefined();
});

test.each(["light", "dark"] as const)("phone-width %s DOM shows saved slots and option-specific failures", scheme => {
  const prevWidth = window.innerWidth;
  try {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 360 });
    const options = demoKitchenOptions();
    const { container } = render(<MutinyThemeProvider colorScheme={scheme}>
      <div style={{ width: "360px" }}><KitchenCompareCard options={options} /></div>
    </MutinyThemeProvider>);
    expect(screen.queryByRole("region", { name: "Option B" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Compare saved options" }));
    expect(window.innerWidth).toBe(360);
    expect(container.querySelector("[data-mutiny-scheme]")).toHaveAttribute("data-mutiny-scheme", scheme);
    const a = within(screen.getByRole("region", { name: "Option A" }));
    const b = within(screen.getByRole("region", { name: "Option B" }));
    const c = within(screen.getByRole("region", { name: "Option C" }));
    expect(a.getByText(/Too narrow/)).toBeVisible();
    expect(a.getByText(/Clash in the modeled bay/)).toBeVisible();
    expect(b.getByText(/hits the modeled wye/)).toBeVisible();
    expect(c.queryByText(/hits the modeled wye/)).not.toBeInTheDocument();
    expect(b.getByRole("img", { name: "Option B kitchen plan" }).querySelector("svg")).not.toBeNull();
    expect(b.getByText("rough")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Hide comparison" }));
    expect(screen.queryByRole("region", { name: "Option B" })).not.toBeInTheDocument();
  } finally { Object.defineProperty(window, "innerWidth", { configurable: true, value: prevWidth }); }
});

test("empty comparison shows where to save and has no misleading current-design comparison", () => {
  render(<KitchenCompareCard options={{}} />);
  expect(screen.getByText(/Save a version in Options/)).toBeVisible();
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

test("the Kitchen panel entry point expands the comparison and can unmount safely", () => {
  const panel = document.createElement("main"), host = document.createElement("div");
  panel.append(host); document.body.append(panel);
  try {
    act(() => mountKitchenCompare(host, panel, demoKitchenOptions()));
    expect(panel).not.toHaveClass("kitchen-comparing");
    fireEvent.click(within(panel).getByRole("button", { name: "Compare saved options" }));
    expect(panel).toHaveClass("kitchen-comparing");
    expect(within(panel).getByRole("region", { name: "Option B" })).toBeVisible();
    fireEvent.click(within(panel).getByRole("button", { name: "Hide comparison" }));
    expect(panel).not.toHaveClass("kitchen-comparing");
  } finally {
    act(() => unmountKitchenCompare(panel));
    panel.remove();
  }
});
