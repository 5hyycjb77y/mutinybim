import { act, fireEvent, render, screen } from "@testing-library/react";
import { MutinyThemeProvider } from "@permitzip/bim-ui";
import { LightControls, type LightControlsSource, type Study } from "../light-controls";

function study(): LightControlsSource {
  let state: Study = { month: 1, day: 31, hour: 10, tint: "warm" };
  const listeners = new Set<() => void>();
  return {
    site: { latBandDeg: 0, trueNorthDeg: 0 }, compact: () => true, count: () => 0, incomplete: () => true,
    read: () => state, change(next) { state = next; listeners.forEach(fn => fn()); },
    subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    finish: jest.fn().mockReturnValue("Changed"),
    snapshot: jest.fn().mockRejectedValue(new Error("Unavailable")),
  };
}

it.each(["light", "dark"] as const)("supports a 375px %s host, valid dates, dusk and absent geometry", async scheme => {
  const source = study();
  const { container } = render(<div style={{ width: 375 }}><MutinyThemeProvider colorScheme={scheme}>
    <LightControls source={source} />
  </MutinyThemeProvider></div>);
  expect(container.querySelector('[data-mutiny-scheme="' + scheme + '"]')).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Modelled month"), { target: { value: "2" } });
  expect(source.read().day).toBe(28);
  fireEvent.click(screen.getByText("June solstice"));
  expect(source.read()).toMatchObject({ month: 6, day: 21, hour: 9 });
  fireEvent.change(screen.getByRole("slider"), { target: { value: "12" } });
  expect(source.read().hour).toBe(12);
  fireEvent.click(screen.getByText("After sunset"));
  expect(screen.getByText(/below the horizon/)).toBeVisible();
  fireEvent.change(screen.getByLabelText("Fixture colour at dusk"), { target: { value: "cool" } });
  expect(source.read().tint).toBe("cool");
  expect(screen.getByText(/Modelled fixtures · 0/)).toBeVisible();
  expect(screen.getByText(/Window light not proven/)).toBeVisible();
  await act(async () => { fireEvent.click(screen.getByText("Capture this view")); });
  expect(screen.getByText(/Picture unavailable/)).toBeVisible();
});

it("offers finish changes in walk mode without forwarding key events", () => {
  const source = study(), key = jest.fn();
  render(<div onKeyDown={key}><LightControls source={source} walking /></div>);
  fireEvent.click(screen.getByText("Light"));
  const control = screen.getByLabelText("Change floor here");
  fireEvent.keyDown(control, { key: "w" });
  expect(key).not.toHaveBeenCalled();
  fireEvent.change(control, { target: { value: "architecture.wood_oak" } });
  expect(source.finish).toHaveBeenCalledWith("floor", "architecture.wood_oak");
  fireEvent.click(screen.getByText("Close"));
  expect(screen.queryByRole("slider")).toBeNull();
});
