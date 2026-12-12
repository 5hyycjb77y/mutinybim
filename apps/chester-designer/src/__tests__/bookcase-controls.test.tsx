// @mutinybim-bare-kernel: interact with the panel and Three scene; no app writes or proof generation.
import { act, fireEvent, screen, within } from "@testing-library/react";
import * as THREE from "three";
import { renderBookcases, unmountBookcases } from "../bookcases-card";
import { savedSlides } from "./bookcase-report";

function mount() {
  const host = document.createElement("div"), scene = new THREE.Scene();
  document.body.append(host);
  host.dataset.mutinyScheme = "dark";
  act(() => renderBookcases(host, { scene, anchor: { x: 0, y: 0, floor: 0 }, invalidate: jest.fn(), frame: jest.fn() }));
  expect(host.querySelector(".bookcases-card")).toBeTruthy();
  return scene;
}
afterEach(() => {
  act(() => unmountBookcases());
  document.body.replaceChildren();
  jest.useRealTimers();
});

async function load(report: unknown) {
  const file = { size: 1024, text: async () => JSON.stringify(report) };
  await act(async () => { fireEvent.change(screen.getByLabelText(/Load saved travel report/), { target: { files: [file] } }); });
}

it("plays and pauses one signed stroke at a time, then cancels playback and releases the scene on tab exit", async () => {
  jest.useFakeTimers();
  const scene = mount();
  expect(screen.getByRole("button", { name: "Play TV leaf" })).toBeDisabled();
  expect(scene.children).toHaveLength(0);
  await load(savedSlides());
  fireEvent.click(screen.getByRole("button", { name: "Play TV leaf" }));
  const [tv, book] = scene.children[0].children;
  const parked = tv.position.z, other = book.position.z;
  act(() => { jest.advanceTimersByTime(1500); });
  expect(parked - tv.position.z).toBeCloseTo(0.68, 1);
  expect(book.position.z).toBe(other);
  fireEvent.click(screen.getByRole("button", { name: "Pause TV leaf" }));
  const held = tv.position.z;
  act(() => { jest.advanceTimersByTime(500); });
  expect(tv.position.z).toBe(held);
  fireEvent.click(screen.getByRole("button", { name: "Play Book leaf" }));
  act(() => { jest.advanceTimersByTime(3100); });
  expect(tv.position.z).toBe(parked);
  expect(book.position.z - other).toBeCloseTo(1.3653);
  fireEvent.click(screen.getByRole("button", { name: "Play Book leaf" }));
  expect(book.position.z).toBe(other);
  act(() => unmountBookcases());
  act(() => { jest.advanceTimersByTime(3100); });
  expect(scene.children).toHaveLength(0);
});

it("scrubs the plug variant through a saved contact and an unproven gap, then drops stale evidence", async () => {
  const scene = mount();
  await load(savedSlides());
  fireEvent.change(screen.getByLabelText("Receptacle"), { target: { value: "plug" } });
  const tv = within(screen.getByRole("region", { name: "TV leaf" }));
  const scrub = (value: string) => fireEvent.change(tv.getByRole("slider"), { target: { value } });
  scrub("47");
  expect(tv.getByText("Saved at this position: Blocked")).toBeVisible();
  expect(scene.children).toHaveLength(1);
  scrub("80");
  expect(tv.getByText("Saved at this position: Not proven")).toBeVisible();
  expect(tv.getByText("Stored full-stroke result: Blocked")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Leaf depth (in)"), { target: { value: "10" } });
  expect(scene.children).toHaveLength(0);
  expect(tv.getByText("Stored full-stroke result: Not proven")).toBeVisible();
  expect(tv.getByRole("button")).toBeDisabled();
});

it("never upgrades a contradictory stored summary even when the file has the right A2 basis", async () => {
  const scene = mount(), report = savedSlides();
  report.options[0].movers[0].parkedToClosed.clearBeforeMm = 0;
  await load(report);
  const tv = within(screen.getByRole("region", { name: "TV leaf" }));
  expect(tv.queryByText("Stored full-stroke result: Clear")).toBeNull();
  fireEvent.change(tv.getByRole("slider"), { target: { value: "100" } });
  expect(tv.getByText("Saved at this position: Not proven")).toBeVisible();
  expect(scene.children).toHaveLength(0);
});
