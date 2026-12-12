// @mutinybim-bare-kernel: real tab, model adapter and local storage, no house or pack registration.
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MutinyThemeProvider } from "@permitzip/bim-ui";
import { renderTape, TapePanel, unmountTape } from "../tape-tab";
import { tapeMeasurements } from "../tape-measurements";
import { loadTape, saveTape, tapeExport } from "../tape";
import * as store from "../store";

const rows = tapeMeasurements({}, {
  runs: [{ id: "N", length: 50 }, { id: "E", length: 100 }], built: true, twin: false,
}, []).slice(0, 2);
const readings = () => loadTape("demo", localStorage);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
function add(value: string, label = "Sink wall") {
  const input = screen.getByLabelText("Tape reading: " + label);
  fireEvent.change(input, { target: { value } });
  fireEvent.submit(input.closest("form")!);
}

afterEach(() => {
  act(() => unmountTape());
  localStorage.clear();
});

test("real tab retains multiple readings and their capture basis, edits a specific reading and persists undo", async () => {
  const download = jest.spyOn(store, "saveBlob").mockImplementation(() => {});
  const host = document.createElement("div");
  document.body.append(host);
  try {
    act(() => renderTape(host, "demo", 2, rows));
    expect(host.querySelector(".tape-tab")).toBeInTheDocument();
    expect(screen.getByText("Tape this next: Sink wall")).toBeVisible();
    add("50");
    expect(screen.getByText("Tape this next: Range wall")).toBeVisible();
    add("100", "Range wall");
    add("50¼");
    expect(screen.getByText(/2 readings · Spread: 6.35 mm/)).toBeVisible();
    expect(screen.queryByText(/Re-tape/)).not.toBeInTheDocument();
    const before = readings();
    act(() => renderTape(host, "demo", 3, rows));
    click("Edit reading 1: Sink wall");
    const correction = screen.getByLabelText("Correct reading 1: Sink wall");
    fireEvent.change(correction, { target: { value: "wrong" } });
    click("Save correction");
    expect(readings()).toEqual(before);
    fireEvent.change(correction, { target: { value: "48" } });
    click("Save correction");
    expect(readings()).toEqual([{ ...before[0], measuredMm: 48 * 25.4 }, before[1], before[2]]);
    expect(screen.getByText("Re-tape: over ¼ in apart")).toBeVisible();
    click("Delete reading 2: Sink wall");
    expect(readings().map(r => r.measurementId)).toEqual(["kitchen.sink-wall", "kitchen.range-wall"]);
    expect(screen.queryByText(/Re-tape/)).not.toBeInTheDocument();
    click("Export observations (JSON)");
    const blob = download.mock.calls[0][0];
    const json = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    expect(JSON.parse(json)).toEqual(tapeExport("demo", readings()));
    click("Undo last tape change");
    expect(screen.getByText("Re-tape: over ¼ in apart")).toBeVisible();
    click("Undo last tape change");
    expect(readings()).toEqual(before);
    act(() => unmountTape());
    act(() => renderTape(host, "demo", 4, rows));
    expect(screen.getByText(/2 readings · Spread: 6.35 mm/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Undo last tape change" })).toBeDisabled();
    act(() => renderTape(host, "another-model", 4, rows));
    expect(screen.queryByText(/2 readings/)).not.toBeInTheDocument();
  } finally { host.remove(); }
});

test("undoing a pending edit's target cannot redirect the draft to another record", () => {
  render(<TapePanel modelId="demo" revision={1} rows={rows}/>);
  add("49");
  add("50");
  click("Edit reading 2: Sink wall");
  fireEvent.change(screen.getByLabelText("Correct reading 2: Sink wall"), { target: { value: "3000 mm" } });
  click("Undo last tape change");
  expect(screen.queryByText("Save correction")).not.toBeInTheDocument();
  expect(readings().map(r => r.measuredMm)).toEqual([49 * 25.4]);
  expect(screen.getByLabelText("Tape reading: Sink wall")).toHaveValue("");
});

test("storage failure keeps a visible warning and the in-memory readings available for export", () => {
  render(<TapePanel modelId="demo" revision={1} rows={rows}/>);
  jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
  add("52");
  expect(screen.getByText(/Could not save/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Export observations (JSON)" })).toBeEnabled();
  expect(readings()).toEqual([]);
});

test.each(["light", "dark"] as const)("320px %s panel: deletes just one duplicate, cancels edits and reranks hints", scheme => {
  const one = { measurementId: "kitchen.sink-wall", measuredMm: 1250, observedAt: "2026-01-02T03:04:05.000Z",
    modelMmAtCapture: 1270, modelRevision: 3 };
  saveTape("demo", [one, { ...one }], localStorage);
  const { container } = render(<div style={{ width: 320 }}><MutinyThemeProvider className="tape-tab" colorScheme={scheme}>
    <TapePanel modelId="demo" revision={4} rows={rows}/>
  </MutinyThemeProvider></div>);
  expect(container.querySelector(".tape-tab")).toHaveAttribute("data-mutiny-scheme", scheme);
  click("Delete reading 1: Sink wall");
  expect(readings()).toEqual([one]);
  click("Edit reading 1: Sink wall");
  click("Cancel correction");
  expect(readings()).toEqual([one]);
  add("105", "Range wall");
  expect(screen.getByText("Tape this next: Range wall")).toBeVisible();
  click("Undo last tape change");
  expect(screen.getByText("Tape this next: Sink wall")).toBeVisible();
});

test("a correction draft follows its record across a neighboring deletion and never transfers when switching targets", () => {
  render(<TapePanel modelId="demo" revision={1} rows={rows}/>);
  add("1000 mm");
  add("1100 mm");
  add("1200 mm");
  click("Edit reading 2: Sink wall");
  fireEvent.change(screen.getByLabelText("Correct reading 2: Sink wall"), { target: { value: "1101 mm" } });
  click("Delete reading 1: Sink wall");
  expect(screen.getByLabelText("Correct reading 1: Sink wall")).toHaveValue("1101 mm");
  click("Edit reading 2: Sink wall");
  expect(screen.getByLabelText("Correct reading 2: Sink wall")).toHaveValue("1200 mm");
  click("Cancel correction");
  expect(readings().map(r => r.measuredMm)).toEqual([1100, 1200]);
});
