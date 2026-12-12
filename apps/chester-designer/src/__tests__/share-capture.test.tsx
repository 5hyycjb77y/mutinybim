// @mutinybim-bare-kernel: projection takes read models, not write access to the kernel.
import { act, fireEvent, screen } from "@testing-library/react";
import { renderBookcases, shareBookcases, unmountBookcases } from "../bookcases-card";
import { captureDesign } from "../share-capture";
import { designShare } from "../share-format";
import { loadTape, saveTape } from "../tape";
import { example } from "./share-example";

const leaked = "DO-NOT-COPY";
const square = [{ x: 10, y: 5 }, { x: 20, y: 5 }, { x: 20, y: 15 }, { x: 10, y: 15 }];
const first = { id: "living", name: "Living room", outline: square };
const room = { id: leaked, name: leaked, outline: square };
const source = {
  rooms: [first, room],
  selectedId: "living",
  walls: [{ from: square[0]!, to: square[1]!, id: leaked }],
  pieces: [{ name: "Sofa", roomId: "living", footprint: square, finish: "Ivory bouclé", mark: leaked }],
  finishes: () => ["Floor: Oak boards"],
  kitchen: { built: true, twin: false, line: "flat" as const, runs: [{ id: "E", start: square[0], name: leaked,
    items: [{ kind: "range" as const, w: 36, model: "RNG-36-GS", price: leaked }] }] },
  bookcases: { ...example.bookcases, report: leaked },
  observations: [{ ...example.tape[0]!, otherNote: leaked }],
  site: { label: leaked }, visualAsset: leaked, options: { A: { note: leaked } },
};

test("only explicit display fields cross; the drawing has no site origin and labels are from the app", () => {
  const design = captureDesign(source, false);
  expect(design.selected).toBe(0);
  expect(design.rooms[0]).toEqual({ name: "Living room", shape: [0, 1000, 1000, 1000, 1000, 0, 0, 0], finishes: ["Floor: Oak boards"] });
  expect(design.pieces[0]).toMatchObject({ name: "Sofa", room: 0, finish: "Ivory bouclé" });
  expect(design.kitchen.runs[0]?.items[0]?.model).toBe("RNG-36-GS");
  expect(design.bookcases).toEqual(example.bookcases);
  expect(designShare("https://example.test/", design).json).not.toContain(leaked);
});

test("read back real Tape storage rows without leaking future fields, opt in just the note", () => {
  const storage = window.localStorage;
  saveTape("synthetic", source.observations, storage);
  const loaded = { ...source, observations: loadTape("synthetic", storage) };
  expect(captureDesign(loaded, false).tape[0]).not.toHaveProperty("note");
  expect(captureDesign(loaded, true).tape).toEqual(example.tape);
  expect(captureDesign(loaded, false).tape[0]).not.toHaveProperty("note");
});

test("Bookcases keeps the latest preview in this tab, even as the user leaves the card", () => {
  const host = document.createElement("div");
  document.body.append(host);
  try {
    act(() => renderBookcases(host));
    fireEvent.change(screen.getByLabelText("Receptacle"), { target: { value: "plug" } });
    fireEvent.change(screen.getByLabelText("Leaf depth (in)"), { target: { value: "10" } });
    fireEvent.change(screen.getAllByRole("slider")[0]!, { target: { value: "31" } });
    act(() => unmountBookcases());
    expect(shareBookcases()).toMatchObject({ receptacle: "plug", depth: 10, tv: 31, book: 0 });
    act(() => renderBookcases(host));
    expect(screen.getByLabelText("Leaf depth (in)")).toHaveValue(10);
  } finally { act(() => unmountBookcases()); host.remove(); }
});
