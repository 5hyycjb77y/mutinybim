// @mutinybim-bare-kernel: view component without a running viewer
import { render, screen, fireEvent } from "@testing-library/react";
import { MutinyThemeProvider } from "@permitzip/bim-ui";
import { House } from "../house";
import { blankKitchen } from "./kitchen-compare-fixture";
import { originalMap } from "../design-changes";
import { SchemeSession } from "../scheme-session";
import { Gallery } from "../scheme-gallery";

test.each(["light", "dark"] as const)("designer can browse, name and edit a copy using controls in %s", theme => {
  const base = blankKitchen(), house = new House(base);
  const storage = { getItem: () => null, setItem: jest.fn() };
  const session = new SchemeSession({
    house, base, tape: () => undefined, setTape: jest.fn(), circuits: () => originalMap(base), storage: () => storage,
  });
  render(<MutinyThemeProvider colorScheme={theme}><Gallery session={session} view={jest.fn()}/></MutinyThemeProvider>);
  expect(screen.getByRole("article", { name: "Open plan" })).toBeInTheDocument();
  expect(screen.getAllByText("not proven")).toHaveLength(6);
  fireEvent.click(screen.getByRole("button", { name: "Next scheme" }));
  expect(screen.getByRole("article", { name: "Keep the wall, refresh" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Fork/ }));
  fireEvent.change(screen.getByLabelText(/Design name/), { target: { value: "Library variant" } });
  fireEvent.change(screen.getByLabelText(/Living room walls/), { target: { value: "Cedar slats" } });
  fireEvent.click(screen.getByRole("button", { name: "Save copy" }));
  expect(storage.setItem).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("article", { name: "Library variant" })).toBeInTheDocument();
  expect(session.current.edits[0].value).toBe("Cedar slats");
});
