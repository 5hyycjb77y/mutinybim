// SPDX-License-Identifier: Apache-2.0
// @mutinybim-bare-kernel: synthetic props; no private model or loaded assets.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { BookcaseCutList } from "../bookcase-cut-list";
import * as cuts from "../bookcase-cuts";
import { bookcaseOption } from "../bookcase-options";
import { leafMass } from "../bookcases";
import * as store from "../store";

const preview = () => fireEvent.click(screen.getByRole("button", { name: "Preview ¼ in alternate" }));
const read = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = reject;
  reader.readAsText(blob);
});

it("carries exact 1/32 and 1/16 inch back widths and long grain through the live production list and downloaded HTML", async () => {
  const base = bookcaseOption("v3a", "model");
  // After subtracting the two 3/4" sides and splitting in half:
  // 49 9/16" -> 24 1/32"; 49 5/8" -> 24 1/16".
  const option = { ...base, tv: { ...base.tv, width: 49.5625 }, book: { ...base.book, width: 49.625 } };
  const snapshot = JSON.stringify(option);
  expect(option.tv.ply.lbPerSqftBack).toBe(1.6);
  expect(option.book.ply.lbPerSqftBack).toBe(1.6);
  const before = [leafMass(option.tv), leafMass(option.book)];
  const save = jest.spyOn(store, "saveBlob").mockImplementation(() => {});
  render(<BookcaseCutList option={option} />);
  expect(screen.queryByRole("region", { name: "Proposed cut list" })).toBeNull();
  preview();
  const opened = screen.getByRole("region", { name: "Proposed cut list" });
  expect(within(opened).getByText(/T03 · Back/).parentElement).toHaveTextContent(/24\.03125 × .*Grain H/);
  expect(within(opened).getByText(/B03 · Back/).parentElement).toHaveTextContent(/24\.0625 × .*Grain H/);
  expect(within(opened).getByText(/T05 · Base/).parentElement).toHaveTextContent(/48\.0625 × .*Grain W .*turn 90°/);

  fireEvent.click(screen.getByRole("button", { name: "Save printable list" }));
  const [html, name] = save.mock.calls[0];
  expect(name).toBe("v3a-model-alternate.html");
  const doc = new DOMParser().parseFromString(await read(html), "text/html");
  expect(doc.body.textContent).toContain("Not a fabrication release.");
  for (const [id, w] of [["T03", 24.03125], ["B03", 24.0625]] as const) {
    const marks = [...doc.querySelectorAll("svg g title")].filter(t => t.textContent?.startsWith(id + " ·"));
    expect(marks).toHaveLength(1);
    const outline = marks[0].parentElement!.querySelector("rect")!;
    expect(Number(outline.getAttribute("width"))).toBe(w);
    expect(Number(outline.getAttribute("height"))).toBeGreaterThan(90); // long grain, no turn
    expect(marks[0].closest("article")!.querySelector("h4")!.textContent).toContain("¼ in");
  }
  expect(JSON.stringify(option)).toBe(snapshot);
  expect([leafMass(option.tv), leafMass(option.book)]).toEqual(before);
});

it("does not evaluate an unselected alternate and fails closed with no save when the selected option cannot be planned", () => {
  const exact = bookcaseOption("v3b", "model");
  const invalid = { ...exact, tv: { ...exact.tv, width: 49.56251 } };
  const plan = jest.spyOn(cuts, "planBookcaseAlternate");
  const save = jest.spyOn(store, "saveBlob").mockImplementation(() => {});
  const { rerender } = render(<BookcaseCutList option={invalid} />);
  expect(plan).not.toHaveBeenCalled();
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
  preview();
  expect(plan).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("status")).toHaveTextContent(/Incomplete cut list: T03 width .*0\.00025 mm grid/);
  expect(screen.queryByRole("region", { name: "Proposed cut list" })).toBeNull();
  expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
  const newOption = bookcaseOption("v3b", "tape");
  rerender(<BookcaseCutList option={newOption} />);
  expect(plan).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
  expect(save).not.toHaveBeenCalled();
});
