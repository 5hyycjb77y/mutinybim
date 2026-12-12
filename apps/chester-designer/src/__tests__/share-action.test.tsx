// @mutinybim-bare-kernel: exercise the app's panel mount and outbound controls.
import { act, fireEvent, screen } from "@testing-library/react";
import { renderShare, unmountShare } from "../share-action";
import { parseShareLink } from "../share-format";
import { parseFile, saveBlob } from "../store";
import { example } from "./share-example";

jest.mock("../store", () => ({ ...jest.requireActual("../store"), saveBlob: jest.fn() }));
const capture = (notes: boolean) => ({ ...example, tape: notes ? example.tape : example.tape.map(({ note: _note, ...v }) => v) });

function mount(many = false) {
  const panel = document.createElement("div");
  panel.dataset.mutinyScheme = "dark";
  document.body.append(panel);
  act(() => renderShare(panel, notes => {
    const design = capture(notes);
    return many ? { ...design, tape: Array(100).fill(design.tape[0]) } : design;
  }));
  expect(panel.querySelector(".design-share")).toHaveAttribute("data-mutiny-scheme", "dark");
}
afterEach(() => { act(() => unmountShare()); document.body.replaceChildren(); });

test("the sender must choose notes for this snapshot only; changing consent withdraws the old link", () => {
  mount();
  const prepare = () => {
    fireEvent.click(screen.getByRole("button", { name: /prepare snapshot/i }));
    const url = (screen.getByRole("textbox") as HTMLInputElement).value;
    return parseShareLink(new URL(url).hash);
  };
  expect(prepare()).toEqual(capture(false));
  fireEvent.click(screen.getByRole("checkbox"));
  expect(prepare()).toEqual(capture(true));
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(prepare()).toEqual(capture(false));
  expect(() => parseFile(JSON.stringify(capture(false)))).toThrow();
});

test("the large-file route offers an explicit download, not a truncated link or automatic transfer", () => {
  mount(true);
  fireEvent.click(screen.getByRole("button", { name: /prepare snapshot/i }));
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(saveBlob).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /download snapshot/i }));
  expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), "chester-snapshot.json");
  expect(screen.getByRole("link", { name: /open a snapshot/i })).toHaveAttribute("href", "#design-file");
});
