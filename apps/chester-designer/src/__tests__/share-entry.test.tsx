// @mutinybim-bare-kernel: entering the recipient route must not initialize an editor.
import { act, fireEvent, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { designShare, FILE_VIEW } from "../share-format";
import { example } from "./share-example";

const mockEditor = jest.fn();
jest.mock("../app", () => { mockEditor(); return {}; });

function inert() {
  expect(document.querySelector("input,button,select,textarea,canvas,[contenteditable=true],#stage,#bar,#panel,#file")).toBeNull();
  expect(window).not.toHaveProperty("chester");
  fireEvent.keyDown(window, { key: "Delete" });
  fireEvent.keyDown(window, { key: "z", ctrlKey: true });
  const plan = screen.getByRole("img", { name: /plan/i });
  fireEvent.pointerDown(plan);
  fireEvent.pointerMove(plan);
  fireEvent.pointerUp(plan);
  fireEvent.drop(plan);
  expect(screen.getByRole("banner")).toHaveTextContent(/view only/i);
  expect(mockEditor).not.toHaveBeenCalled();
}

test("the actual entry replaces the editor shell before loading any editor, model, or persistence code", async () => {
  const html = readFileSync(join(__dirname, "../../index.html"), "utf8");
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
  const get = jest.spyOn(Storage.prototype, "getItem");
  const put = jest.spyOn(Storage.prototype, "setItem");
  const sent = designShare(location.href, example);
  if (sent.type !== "link") throw Error("expected link");
  history.replaceState(null, "", sent.url);
  await act(async () => { await (await import("../start")).boot; });
  inert();
  expect(screen.getByText(/Check ¼/)).toBeInTheDocument();
  expect(screen.getByText(/Oak boards/)).toBeInTheDocument();
  expect(screen.getByText(/Flat-pack/)).toBeInTheDocument();
  expect(screen.getByText(/1120 mm/)).toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
});

test("a file opens in the same reader; a bad link or file never falls through to an editor", async () => {
  const { openSharedView } = await import("../share-view");
  await act(async () => { openSharedView("#design=broken"); });
  expect(screen.getByRole("alert")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
  const write = jest.spyOn(Storage.prototype, "setItem");
  await act(async () => { openSharedView(FILE_VIEW); });
  const file = screen.getByLabelText(/open snapshot/i);
  const deliver = async (text: string) => {
    await act(async () => {
      fireEvent.change(file, { target: { files: [{ size: text.length, text: async () => text }] } });
    });
  };
  await deliver('{"app":"not a snapshot"}');
  expect(screen.getByRole("alert")).toBeInTheDocument();
  await deliver(JSON.stringify(example));
  inert();
  expect(write).not.toHaveBeenCalled();
});
