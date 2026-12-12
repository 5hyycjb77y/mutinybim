// @mutinybim-bare-kernel: independent check of read-only plans and A2 receipt isolation.
import { act, fireEvent, screen, within } from "@testing-library/react";
import { bookcaseOption, type BookcaseOption } from "../bookcase-options";
import { renderBookcases, shareBookcases, unmountBookcases } from "../bookcases-card";
import { savedSlides } from "./bookcase-report";

function mount(scheme: "light" | "dark") {
  const host = document.createElement("aside");
  host.id = "panel";
  host.dataset.mutinyScheme = scheme;
  host.style.width = "320px";
  document.body.append(host);
  act(() => renderBookcases(host));
  return within(screen.getByRole("region", { name: "Compare bookcase options" }));
}

afterEach(() => {
  act(() => unmountBookcases());
  document.body.replaceChildren();
});

function edges(plan: Element) {
  return Array.from(plan.querySelectorAll("rect"), r => {
    const start = Number(r.getAttribute("x"));
    return { start, end: start + Number(r.getAttribute("width")) };
  });
}

// Expected motion increments from the a09cdf16 layout equations, not the generated report.
const choices = [
  { version: "v3a", basis: "Model-sized", obstruction: 0, tvTravel: 52, bookTravel: 5 },
  { version: "v3b", basis: "Model-sized", obstruction: 5.275, tvTravel: 51.975, bookTravel: 0 },
  { version: "v3b", basis: "Tape-sized", obstruction: 3, tvTravel: 54.25, bookTravel: 0 },
  { version: "v3a", basis: "Tape-sized", obstruction: 0, tvTravel: 54.5, bookTravel: 2.5 },
] as const;
function select(panel: ReturnType<typeof mount>, version: string, basis: string) {
  fireEvent.click(panel.getByRole("button", { name: version }));
  fireEvent.click(panel.getByRole("button", { name: basis }));
}

it.each(["light", "dark"] as const)("keeps both drawn endpoint poses faithful in the %s narrow host", scheme => {
  const panel = mount(scheme);
  expect(screen.getByRole("region", { name: "Compare bookcase options" }).closest(".bookcases-card"))
    .toHaveAttribute("data-mutiny-scheme", scheme);
  for (const c of choices) {
    select(panel, c.version, c.basis);
    expect(panel.getByRole("button", { name: c.version })).toHaveAttribute("aria-pressed", "true");
    expect(panel.getByRole("button", { name: c.basis })).toHaveAttribute("aria-pressed", "true");
    const parked = panel.getByRole("img", { name: /Parked plan/ });
    const closed = panel.getByRole("img", { name: /Closed plan/ });
    expect(parked).toHaveAttribute("width", "100%");
    expect(closed).toHaveAttribute("width", "100%");
    const [tv, book] = edges(parked), [tvEnd, bookEnd] = edges(closed);
    // The 56.5 in opening stays fixed across both bases. The left jamb is at
    // -28.25 in and only the TV leaf can intrude into the aperture in these cases.
    expect(Math.max(0, tv.end + 28.25)).toBeCloseTo(c.obstruction, 6);
    expect(book.start).toBeGreaterThan(28.25);
    expect(tvEnd.start - tv.start).toBeCloseTo(c.tvTravel, 6);
    expect(book.start - bookEnd.start).toBeCloseTo(c.bookTravel, 6);
  }
});

it("keeps A2 proof, editing and Share independent through every v3 toggle and archive", async () => {
  const panel = mount("light");
  const tv = within(screen.getByRole("region", { name: "TV leaf" }));
  const file = { size: 1024, text: async () => JSON.stringify(savedSlides()) };
  await act(async () => { fireEvent.change(screen.getByLabelText(/Load saved travel report/), { target: { files: [file] } }); });
  expect(tv.getByText("Stored full-stroke result: Clear")).toBeVisible();

  const before = shareBookcases();
  for (const c of choices) {
    select(panel, c.version, c.basis);
    expect(tv.getByText("Stored full-stroke result: Clear")).toBeVisible();
    expect(panel.getByText(/Travel not verified/)).toHaveTextContent("not site clearances");
    expect(panel.getByText(/No hardware or site check/)).toHaveTextContent("qualified reviewer");
    expect(panel.queryByText(/Stored full-stroke result/)).not.toBeInTheDocument();
    expect(panel.getAllByRole("table", { name: /not a design load/ })).toHaveLength(2);
    expect(shareBookcases()).toEqual(before);
  }
  fireEvent.click(panel.getByRole("button", { name: /superseded/ }));
  expect(panel.getByRole("button", { name: "Model-sized" })).toBeDisabled();
  expect(panel.getByRole("button", { name: "Tape-sized" })).toBeDisabled();
  expect(shareBookcases()).toEqual(before);

  fireEvent.change(screen.getByLabelText("Leaf depth (in)"), { target: { value: "10" } });
  expect(tv.getByText("Stored full-stroke result: Not proven")).toBeVisible();
  expect(screen.getByRole("button", { name: "Play TV leaf" })).toBeDisabled();
  expect(shareBookcases()).not.toEqual(before);
  select(panel, "v3a", "Model-sized");
  expect(edges(panel.getByRole("img", { name: /Parked plan/ }))[0].end).toBeCloseTo(-28.75, 6);
  expect(panel.getByText(/Travel not verified/)).toBeVisible();
});

it("does not let a downstream cut-list consumer mutate later mechanical inputs", () => {
  const pristine = structuredClone(bookcaseOption("v3a", "model"));
  const untrusted: BookcaseOption = bookcaseOption("v3a", "model");
  untrusted.tv.booksPerFt[0] = -99;
  untrusted.tv.pins.size = -99;
  untrusted.data.tv.full.lb = -99;
  expect(bookcaseOption("v3a", "model")).toEqual(pristine);
});
