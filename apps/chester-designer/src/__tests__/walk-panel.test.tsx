// @mutinybim-bare-kernel: verify the walk menu with an isolated camera adapter.
import { act, fireEvent, render } from "@testing-library/react";
import { MutinyThemeProvider } from "@permitzip/bim-ui";
import { WalkPanel, walkPanel } from "../walk-panel";

it.each(["light", "dark"] as const)("offers room navigation and named viewpoints in %s at phone width", scheme => {
  const pose = { x: 4, y: 2, yaw: -1, pitch: 0 };
  const go = jest.fn(() => true), restore = jest.fn(() => true), save = jest.fn(() => true);
  const release = jest.fn(), bind = jest.fn(() => release);
  const actions = { measure: jest.fn(), rooms: () => [{ name: "Living room", go }], restore, saved: () => [{ name: "Sink", pose }],
    save, capture: () => pose, bind, exit: jest.fn() };
  const ui = render(<div style={{ width: "375px" }}><MutinyThemeProvider colorScheme={scheme}>
    <WalkPanel actions={actions} message="" />
  </MutinyThemeProvider></div>);
  expect(bind).toHaveBeenCalledWith(expect.any(HTMLDivElement), expect.any(HTMLButtonElement), expect.any(HTMLSpanElement));
  const tap = (name: string) => fireEvent.click(ui.getByRole("button", { name }));
  tap("Go to");
  tap("Living room");
  expect(go).toHaveBeenCalled();
  tap("Stand here");
  fireEvent.change(ui.getByRole("textbox"), { target: { value: "At the nook" } });
  tap("Save on this device");
  expect(save).toHaveBeenCalledWith("At the nook");
  tap("Go to");
  tap("Sink");
  expect(restore).toHaveBeenCalledWith(pose);
  expect(ui.container.textContent).not.toMatch(/"yaw"|"pitch"/);
  ui.unmount();
  expect(release).toHaveBeenCalledTimes(1);
});

it("ignores a pending notice callback after leaving a walk and reopening the view", () => {
  const host = document.createElement("div");
  const actions = { measure: jest.fn(), rooms: () => [], restore: () => true, saved: () => [],
    save: () => true, capture: () => null, bind: () => () => {}, exit: jest.fn() };
  const timer = jest.spyOn(window, "setTimeout");
  const open = () => {
    let panel!: ReturnType<typeof walkPanel>;
    act(() => { panel = walkPanel(host, actions); });
    return panel;
  };
  const first = open();
  act(() => first.notice("View saved on this device."));
  const queued = timer.mock.calls.find(([, delay]) => delay === 3200)?.[0];
  expect(typeof queued).toBe("function");
  act(() => first.dispose());
  const second = open();
  try {
    act(() => second.notice("Choose a room."));
    expect(() => act(() => { if (typeof queued === "function") queued(); })).not.toThrow();
    expect(host.textContent).toContain("Choose a room.");
  } finally {
    act(() => second.dispose());
    timer.mockRestore();
  }
});
