// SPDX-License-Identifier: Apache-2.0
import { mutinyDarkTheme, mutinyDefaultTheme } from "@permitzip/bim-ui";
import { act, fireEvent, screen } from "@testing-library/react";
import { mountHeatLoss, unmountHeatLoss } from "../heat-loss-tab";
import { add, grid, opening } from "./heat-loss-fixture";

const host = document.createElement("div");
beforeEach(() => { document.body.append(host); window.localStorage.clear(); });
afterEach(() => { act(() => unmountHeatLoss()); host.remove(); });
const start = (model = grid()) => act(() => { mountHeatLoss(host, model); });
const edit = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("mounted card converts both ways, retains device edits per model, resets and refreshes", () => {
  const model = grid();
  start(model);
  expect(host.querySelector(".heat-loss")).not.toBeNull();
  expect(screen.getByText(/Whole house:/)).toHaveTextContent(/W.*BTU\/h/);
  expect(screen.getByLabelText(/Outdoor design.*assumed/)).toHaveValue(-10);
  edit(/Outdoor design/, "-15");
  const exact = screen.getByText(/Whole house:/).textContent;
  edit(/Units/, "ip");
  expect(screen.getByLabelText(/Outdoor design.*entered/)).toHaveValue(5);
  expect(screen.getByText(/Whole house:/)).toHaveTextContent(/BTU\/h.*W/);
  edit(/Units/, "si");
  expect(screen.getByText(/Whole house:/).textContent).toBe(exact);
  start(add(model, opening()));
  expect(screen.getByText(/Whole house:/).textContent).not.toBe(exact);
  act(() => unmountHeatLoss());
  start();
  expect(screen.getByText(/Whole house:/).textContent).toBe(exact);
  start({ ...model, modelId: "second" });
  expect(screen.getByLabelText(/Outdoor design.*assumed/)).toHaveValue(-10);
  start();
  fireEvent.click(screen.getByText("Restore assumptions"));
  expect(screen.getByLabelText(/Outdoor design.*assumed/)).toHaveValue(-10);
});

it("does not retain a stale answer for a blank, invalid or incomplete scenario", () => {
  start();
  edit(/Window \(RSI/, "");
  expect(screen.getByText(/Whole-house estimate unavailable/)).toBeVisible();
  expect(screen.queryByText(/Whole house:/)).toBeNull();
  expect(screen.getByText(/Window: enter a number/)).toBeInTheDocument();
  edit(/Window \(RSI/, "0.4");
  edit(/Air changes \(ACH/, "-1");
  expect(screen.getByText(/Air changes cannot be negative/)).toBeInTheDocument();
  edit(/Air changes \(ACH/, "0");
  start(add(grid(), { ...opening(), hostId: "missing" }));
  expect(screen.getByText(/opening not matched/)).toBeInTheDocument();
  expect(screen.queryByText(/Whole house:/)).toBeNull();
  expect(screen.getByText(/comparison unavailable/)).toBeInTheDocument();
});

it.each(["light", "dark"])("uses the scoped %s theme at a 320 px host (DOM, not a layout measurement)", scheme => {
  const previous = window.matchMedia;
  host.style.width = "320px";
  const dark = scheme === "dark";
  try {
    window.matchMedia = (query: string) => ({ ...previous(query), matches: dark });
    start();
    const wrapper = host.querySelector(".heat-loss")!;
    expect(wrapper).toHaveAttribute("data-mutiny-scheme", scheme);
    expect(getComputedStyle(wrapper).getPropertyValue("--mutiny-panel")).toBe((dark ? mutinyDarkTheme : mutinyDefaultTheme).colors.panel);
    expect(wrapper.querySelectorAll("input")).toHaveLength(8);
    expect(screen.getByText(/Whole house:/)).toBeVisible();
  } finally {
    window.matchMedia = previous;
    host.style.width = "";
  }
});
