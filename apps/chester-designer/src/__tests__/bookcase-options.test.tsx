// @mutinybim-bare-kernel: read-only dimensional comparison in the existing panel.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { renderBookcases, shareBookcases, unmountBookcases } from "../bookcases-card";

import { BookcaseOptionsPanel, LiftWarning } from "../bookcase-options-panel";
import { bookcaseOption } from "../bookcase-options";
import { savedSlides } from "./bookcase-report";

function mount(scheme = "dark") {
  const host = document.createElement("div");
  host.dataset.mutinyScheme = scheme;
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

it.each(["dark", "light"])("uses the live %s panel with two plans and no cut-list slot on the archive", scheme => {
  const panel = mount(scheme);
  const themed = document.querySelector(".bookcases-card");
  expect(themed).toHaveAttribute("data-mutiny-scheme", scheme);
  expect(panel.getByRole("img", { name: /Parked plan/ })).toHaveAttribute("width", "100%");
  expect(panel.getByRole("img", { name: /Closed plan/ })).toHaveAttribute("width", "100%");
  fireEvent.click(panel.getByRole("button", { name: /v2b · superseded/ }));
  expect(panel.getByRole("button", { name: "Tape-sized" })).toBeDisabled();
  expect(panel.getByText("52 in clear when open")).toBeVisible();
  expect(panel.getByText(/Legacy sizing/)).toBeVisible();
  expect(panel.getByRole("button", { name: /superseded/ })).toHaveAttribute("data-archive", "true");
});

it.each([
  ["v3a", "model", 52, 52, 52, 5, 56.5],
  ["v3a", "tape", 54.5, 54.5, 54.5, 2.5, 56.5],
  ["v3b", "model", 58, 51.25, 51.975, 0, 51.225],
  ["v3b", "tape", 58, 53.75, 54.25, 0, 53.5],
] as const)("matches the twin report for %s %s; the parked book leaf is clear", (version, basis, tv, book, move, follow, clear) => {
  const option = bookcaseOption(version, basis);
  expect([option.tv.width, option.book.width]).toEqual([tv, book]);
  expect(option.data.tvTravel).toBeCloseTo(move, 6);
  expect(option.data.bookTravel).toBe(follow);
  expect(option.clearIn).toBeCloseTo(clear, 6);
  expect(option.data.bookGap).toBeGreaterThan(0);
  expect(option.data.book.shelfFt).toBeCloseTo((book - 2.25) * 7 / 12, 2);
  expect(option.data.tv.shelfFt).toBeCloseTo((tv - 2.25) * 5 / 12, 2);
});

it("isolates each selection and gives a cut-list consumer only the two current variants", () => {
  const seen = jest.fn(({ tv, book }) => <span>{tv.width}/{book.width}</span>);
  render(<BookcaseOptionsPanel renderCutList={seen}/>);
  expect(screen.getByText("52/52")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "v3b" }));
  expect(screen.getByText("58/51.25")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Tape-sized" }));
  expect(screen.getByText("58/53.75")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /superseded/ }));
  expect(screen.queryByText("58/53.75")).toBeNull();
  expect(seen.mock.calls.some(([o]) => o.version === "v2b")).toBe(false);
});

it("retains an exact matching A2 report but never attributes it to the comparison", async () => {
  const panel = mount();
  const file = { size: 1024, text: async () => JSON.stringify(savedSlides()) };
  await act(async () => { fireEvent.change(screen.getByLabelText(/Load saved travel report/), { target: { files: [file] } }); });
  fireEvent.click(panel.getByRole("button", { name: "v3b" }));
  expect(screen.getByRole("button", { name: "Play TV leaf" })).toBeEnabled();
  expect(panel.queryByText(/Stored full-stroke result/)).toBeNull();
  expect(panel.getByText(/Travel not verified/)).toBeVisible();
});

it("labels both top-track minima on every option and warns on the book leaf only", () => {
  const panel = mount();
  for (const v of ["v3a", "v3b", "v2b"]) {
    fireEvent.click(panel.getByRole("button", { name: new RegExp(v) }));
    expect(panel.getAllByRole("table", { name: /Top track minimum at wheel lift, not a design load/ })).toHaveLength(2);
    expect(panel.getAllByRole("rowheader", { name: /minimum/ })).toHaveLength(6);
    expect(panel.getByText("Book leaf · Soft-close warning")).toBeVisible();
    expect(panel.queryByText("TV leaf · Soft-close warning")).toBeNull();
    if (v !== "v2b") expect(panel.getByText(/0.18 g < 0.20 g/)).toBeVisible();
  }
});

it("shows the report's empty/full loads, not a legacy single reaction or a fixed soft-close string", () => {
  const panel = mount();
  const table = within(panel.getByRole("table", { name: /Book leaf/ }));
  expect(table.getByText("696.1")).toBeVisible();
  expect(table.getByText("646.2")).toBeVisible();
  expect(table.getByText("36.1")).toBeVisible();
  fireEvent.click(panel.getByRole("button", { name: "Tape-sized" }));
  expect(panel.getByText(/0.19 g < 0.20 g/)).toBeVisible();
  expect(panel.queryByText("696.1")).toBeNull();
});

it("fails visibly when only the worst fill lifts a row", () => {
  const report = bookcaseOption("v3b", "model").data.tv;
  const { rerender } = render(<LiftWarning name="Sample" report={report}/>);
  expect(screen.queryByText(/Soft-close/)).toBeNull();
  rerender(<LiftWarning name="Sample" report={{ ...report, worstLiftG: 0.19 }}/>);
  expect(screen.getByText(/Worst fill: 0.19 g < 0.20 g/)).toBeVisible();
});
