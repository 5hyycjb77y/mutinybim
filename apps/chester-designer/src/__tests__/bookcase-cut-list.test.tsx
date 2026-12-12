// @mutinybim-bare-kernel: scoped paper output only; never loads a house.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MutinyThemeProvider } from "@permitzip/bim-ui";
import { BookcasesCard, shareBookcases } from "../bookcases-card";
import * as store from "../store";

const open = () => fireEvent.click(screen.getByRole("button", { name: "Preview ¼ in alternate" }));
const read = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = reject;
  reader.readAsText(blob);
});

it.each(["light", "dark"] as const)("keeps the selected v3 alternate opt-in in a 320px %s host", async scheme => {
  const save = jest.spyOn(store, "saveBlob").mockImplementation(() => {});
  const { container } = render(<div style={{ width: 320 }}>
    <MutinyThemeProvider colorScheme={scheme} className="bookcases-card"><BookcasesCard retain /></MutinyThemeProvider>
  </div>);
  const before = shareBookcases();
  expect(container.querySelector(".bookcases-card")).toHaveAttribute("data-mutiny-scheme", scheme);
  expect(screen.getByText(/uses a ½ in back/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /printable list/i })).toBeNull();
  open();
  const paper = screen.getByRole("region", { name: "Proposed cut list" });
  expect(paper).toHaveTextContent(/v3a · model/i);
  expect(paper).toHaveTextContent("42 blanks");
  expect(paper).toHaveTextContent("Not a fabrication release");
  expect(paper.querySelectorAll("li")).toHaveLength(42);
  const sheets = within(paper).getAllByRole("img");
  expect(sheets.length).toBeGreaterThan(1);
  for (const svg of sheets) expect(svg).toHaveAttribute("viewBox", "0 0 48 96");
  expect(paper.querySelectorAll("svg g")).toHaveLength(42);

  fireEvent.click(screen.getByRole("button", { name: /printable list/i }));
  const [file, name] = save.mock.calls[0];
  expect(name).toBe("v3a-model-alternate.html");
  const print = new DOMParser().parseFromString(await read(file), "text/html");
  expect(print.querySelectorAll("li")).toHaveLength(42);
  expect(print.querySelectorAll("svg")).toHaveLength(sheets.length);
  expect(print.querySelector("script,button,input,canvas")).toBeNull();
  expect(print.body.textContent).toContain("Not a fabrication release");
  fireEvent.click(screen.getByRole("button", { name: "Save SVG 1" }));
  const svg = new DOMParser().parseFromString(await read(save.mock.calls[1][0]), "image/svg+xml");
  expect(svg.documentElement.localName).toBe("svg");
  expect(svg.querySelector("title")?.textContent).toMatch(/v3a · model/);

  fireEvent.click(screen.getByRole("button", { name: /v3b/ }));
  expect(screen.queryByRole("region", { name: "Proposed cut list" })).toBeNull();
  open();
  expect(screen.getByRole("region", { name: "Proposed cut list" })).toHaveTextContent("v3b · model");
  fireEvent.click(screen.getByRole("button", { name: "Tape-sized" }));
  expect(screen.queryByRole("region", { name: "Proposed cut list" })).toBeNull();
  open();
  expect(screen.getByRole("region", { name: "Proposed cut list" })).toHaveTextContent("v3b · tape");
  expect(screen.getByRole("region", { name: "Proposed cut list" })).toHaveTextContent("26.125 × 91.75");
  fireEvent.click(screen.getByRole("button", { name: /v2b/ }));
  expect(screen.queryByRole("button", { name: "Preview ¼ in alternate" })).toBeNull();
  expect(shareBookcases()).toEqual(before);
});
