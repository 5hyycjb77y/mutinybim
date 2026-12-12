// @mutinybim-bare-kernel: production Tape tab, measurement adapter, and localStorage on a synthetic model.
import { act, fireEvent, screen } from "@testing-library/react";
import { loadTape, type TapeObservation } from "../tape";
import { tapeMeasurements } from "../tape-measurements";
import { renderTape, unmountTape } from "../tape-tab";

function rows(sink = 50, range = 100) {
  return tapeMeasurements({}, {
    runs: [{ id: "N", length: sink }, { id: "E", length: range }], built: true, twin: false,
  }, []).slice(0, 2);
}

const read = (modelId = "r2") => loadTape(modelId, localStorage);
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name, exact: true }));

function write(inputName: string, value: string) {
  const input = screen.getByLabelText(inputName, { exact: true });
  fireEvent.change(input, { target: { value } });
  return input;
}

function add(label: string, value: string) {
  fireEvent.submit(write("Tape reading: " + label, value).closest("form")!);
}

let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
});
afterEach(() => {
  act(() => unmountTape());
  host.remove();
  localStorage.clear();
});

test("Undo here restores global observation order without discarding an unsaved correction in the other row", () => {
  act(() => renderTape(host, "r2", 1, rows()));
  add("Sink wall", "1260 mm");
  add("Range wall", "2520 mm");
  add("Sink wall", "1270 mm");
  add("Range wall", "2540 mm");
  const prior = read();

  click("Edit reading 2: Range wall");
  write("Correct reading 2: Range wall", "2535 mm");
  click("Delete reading 1: Sink wall");
  expect(read()).toEqual(prior.slice(1));
  click("Undo here");
  expect(read()).toEqual(prior);

  const draft = screen.getByLabelText("Correct reading 2: Range wall", { exact: true });
  expect(draft).toHaveValue("2535 mm");
  fireEvent.submit(draft.closest("form")!);
  expect(read()).toEqual([...prior.slice(0, 3), { ...prior[3], measuredMm: 2535 }]);
  click("Undo last tape change");
  expect(read()).toEqual(prior);
});

test("same-model redraw reranks from current geometry; switching models drops drafts and undo, not the saved rows", () => {
  act(() => renderTape(host, "r2", 4, rows()));
  add("Sink wall", "1270 mm");
  add("Range wall", "2540 mm");
  const original: TapeObservation[] = read();
  click("Edit reading 1: Sink wall");
  write("Correct reading 1: Sink wall", "1201 mm");
  act(() => renderTape(host, "r2", 5, rows(50, 110)));
  expect(screen.getByText("Tape this next: Range wall")).toBeVisible();
  expect(screen.getByText("Largest difference from model: 254 mm.")).toBeVisible();
  expect(screen.getByLabelText("Correct reading 1: Sink wall")).toHaveValue("1201 mm");
  expect(read()).toEqual(original);

  act(() => renderTape(host, "r2-other", 9, rows(51, 111)));
  expect(screen.queryByText("Save correction")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Undo last tape change" })).toBeDisabled();
  add("Sink wall", "1290 mm");
  expect(read("r2-other")).toEqual([expect.objectContaining({ measuredMm: 1290, modelRevision: 9 })]);
  act(() => renderTape(host, "r2", 5, rows(50, 110)));
  expect(screen.getByRole("button", { name: "Undo last tape change" })).toBeDisabled();
  expect(screen.queryByText("Save correction")).not.toBeInTheDocument();
  expect(read()).toEqual(original);
});
