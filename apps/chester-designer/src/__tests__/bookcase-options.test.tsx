// @mutinybim-bare-kernel: read-only dimensional comparison in the existing panel.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { renderBookcases, shareBookcases, unmountBookcases } from "../bookcases-card";

function mount() {
  const host = document.createElement("div");
  host.dataset.mutinyScheme = "dark";
  document.body.append(host);
  act(() => renderBookcases(host));
  return within(screen.getByRole("region", { name: "Compare bookcase options" }));
}
afterEach(() => {
  act(() => unmountBookcases());
  document.body.replaceChildren();
});

it("compares both widths without changing Share or treating an A2 receipt as v3 travel proof", () => {
  const panel = mount();
  const before = shareBookcases();
  expect(panel.getByRole("button", { name: /v3a/ })).toHaveAttribute("aria-pressed", "true");
  expect(panel.getByText("56.5 in clear when open")).toBeVisible();
  fireEvent.click(panel.getByRole("button", { name: /v3b/ }));
  expect(panel.getByText("51.23 in clear when open")).toBeVisible();
  expect(panel.getByText(/TV leaf covers 5.28 in/)).toBeVisible();
  fireEvent.click(panel.getByRole("button", { name: "Tape-sized" }));
  expect(panel.getByText("53.5 in clear when open")).toBeVisible();
  expect(panel.getByText(/TV leaf covers 3 in/)).toBeVisible();
  expect(panel.getByText(/Travel not verified/)).toBeVisible();
  expect(shareBookcases()).toEqual(before);
  expect(screen.getByRole("button", { name: "Play TV leaf" })).toBeDisabled();
});
