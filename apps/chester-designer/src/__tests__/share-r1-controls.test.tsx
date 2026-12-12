// @mutinybim-bare-kernel: independent controls for the projected data and the real reader entry.
import { act, fireEvent, screen } from "@testing-library/react";
import { captureDesign } from "../share-capture";
import { designShare, FILE_VIEW, MAX_FILE } from "../share-format";
import { example } from "./share-example";

const mockEditor = jest.fn();
jest.mock("../app", () => { mockEditor(); return {}; });

test("translated/rescaled drawings do not reveal origins, labels, IDs, or unrequested notes in either transport", () => {
  const sentinel = "SYNTHETIC-SENDER-ONLY";
  const project = (offset: number, scale: number, includeNotes: boolean) => {
    const outline = [{x: 2, y: 3}, {x: 12, y: 3}, {x: 12, y: 8}, {x: 2, y: 8}]
      .map(({x, y}) => ({x: offset + scale * x, y: -offset + scale * y}));
    return captureDesign({
      rooms: [{ id: sentinel, name: sentinel, outline }],
      walls: [{ from: outline[0]!, to: outline[1]! }],
      pieces: [{ name: sentinel, footprint: outline, roomId: sentinel }],
      selectedId: sentinel,
      finishes: () => [],
      kitchen: { line: "flat", built: false, twin: false, runs: [] },
      bookcases: example.bookcases,
      observations: [{ ...example.tape[0]!, note: sentinel }],
    }, includeNotes);
  };
  const near = project(0, 1, false);
  const far = project(10_000_000, 8, false);
  expect(far).toEqual(near);
  expect(far.rooms[0]?.name).toBe("Room 1");
  expect(far.pieces[0]?.name).toBe("Piece 1");
  expect(far.tape[0]).not.toHaveProperty("note");
  expect(project(0, 1, true).tape[0]?.note).toBe(sentinel);
  for (const limit of [0, 4096]) {
    const out = designShare(location.href, far, limit);
    expect(out.type).toBe(limit ? "link" : "file");
    expect(out.json).not.toContain(sentinel);
    expect(out.json).not.toContain("10000000");
  }
});

test("direct file entry declines oversize and future snapshots, then recovers without waking the editor", async () => {
  history.replaceState(null, "", FILE_VIEW);
  document.body.innerHTML = '<aside id="panel"><button>Editable shell</button></aside>';
  const read = jest.spyOn(Storage.prototype, "getItem");
  const write = jest.spyOn(Storage.prototype, "setItem");
  const oldFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const fetch = jest.fn();
  Object.defineProperty(globalThis, "fetch", { configurable: true, value: fetch });
  try {
    await act(async () => { await (await import("../start")).boot; });
    const input = screen.getByLabelText(/open snapshot/i);
    const dropFile = async (size: number, text: () => Promise<string>) => act(async () => {
      fireEvent.change(input, { target: { files: [{ size, text }] } });
    });
    const unread = jest.fn(async () => JSON.stringify(example));
    await dropFile(MAX_FILE + 1, unread);
    expect(unread).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(input).toBeEnabled();
    await dropFile(1000, async () => JSON.stringify({ ...example, version: 2 }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(input).toBeEnabled();
    await dropFile(1000, async () => JSON.stringify({ ...example, tape: [] }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("No readings.")).toBeInTheDocument();
    expect(document.querySelector("#panel,input,button,[contenteditable]")).toBeNull();
    expect(screen.getByRole("banner")).toHaveTextContent(/view only/i);
    expect(mockEditor).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  } finally {
    if (oldFetch) Object.defineProperty(globalThis, "fetch", oldFetch);
    else Reflect.deleteProperty(globalThis, "fetch");
    history.replaceState(null, "", "/");
  }
});
