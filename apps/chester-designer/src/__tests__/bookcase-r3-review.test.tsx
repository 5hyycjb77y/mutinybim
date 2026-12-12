// @mutinybim-bare-kernel: synthetic exporter receipts routed through the actual card and Three scene.
import { act, fireEvent, screen, within } from "@testing-library/react";
import * as THREE from "three";
import { readSlide, sampleSlide } from "../bookcase-playback";
import { renderBookcases, unmountBookcases } from "../bookcases-card";
import { DEFAULT_CARD_INPUTS } from "../bookcases-card-model";
import { savedSlides } from "./bookcase-report";

afterEach(() => {
  act(() => unmountBookcases());
  document.body.replaceChildren();
});

const rawFile = (report: unknown) => ({ size: 1024, text: async () => JSON.stringify(report) });
const parsePlug = (report: unknown) => readSlide(report, DEFAULT_CARD_INPUTS, "tv", "plug");

it("does not assert Clear between the possible exact prefix and its printed upper rounding", () => {
  const report = savedSlides();
  const answer = report.options[0].movers[0].fix_plug;
  const precisePrefix = 500.06;
  // scripts/bookcases-travel.mts exports Math.round(n * 10) / 10.
  answer.clearBeforeMm = Math.round(precisePrefix * 10) / 10;
  const stroke = parsePlug(report)!;
  expect(stroke).toBeDefined();
  expect(sampleSlide(stroke, 499 / stroke.travelMm).status).toBe("clear");
  expect(500.08).toBeGreaterThan(precisePrefix);
  expect(sampleSlide(stroke, 500.08 / stroke.travelMm).status).toBe("not-proven");
});

it("does not turn a rounded point-contact report into a witness at a different pose", () => {
  const report = savedSlides();
  const answer = report.options[0].movers[0].fix_plug;
  const exactEnter = 600.021, exactExit = 600.039;
  answer.contacts[0].enterMm = Math.round(exactEnter * 10) / 10;
  answer.contacts[0].exitMm = Math.round(exactExit * 10) / 10;
  const stroke = parsePlug(report)!;
  expect(stroke?.state).toBe("blocked");
  expect(600).toBeLessThan(exactEnter);
  expect(sampleSlide(stroke, 600 / stroke.travelMm).status).toBe("not-proven");
});

it("rejects the entire stroke if one of several intervals is off-stroke", () => {
  const report = savedSlides();
  const answer = report.options[0].movers[0].fix_plug;
  answer.contacts.push({ obstacle: "New obstacle", obstacleId: "other", enterMm: 1300, exitMm: 1365.4 });
  const stroke = parsePlug(report);
  expect(stroke).toBeUndefined();
  expect(sampleSlide(stroke, 0).status).toBe("not-proven");
});

it("an older file's delayed result cannot restore Clear or animate after a new mismatched file", async () => {
  const host = document.createElement("div"), scene = new THREE.Scene();
  document.body.append(host);
  act(() => renderBookcases(host, { scene, anchor: { x: 0, y: 0, floor: 0 }, frame: jest.fn(), invalidate: jest.fn() }));
  const upload = screen.getByLabelText(/Load saved travel report/);
  const tv = within(screen.getByRole("region", { name: "TV leaf" }));
  let resolveOld!: (contents: string) => void;
  const oldText = new Promise<string>(resolve => { resolveOld = resolve; });
  fireEvent.change(upload, { target: { files: [{ size: 1024, text: () => oldText }] } });
  const newer = savedSlides();
  newer.bookcaseCardBasis.depthIn = 9;
  await act(async () => { fireEvent.change(upload, { target: { files: [rawFile(newer)] } }); });
  await act(async () => { resolveOld(JSON.stringify(savedSlides())); await oldText; });
  fireEvent.change(tv.getByRole("slider"), { target: { value: "25" } });
  expect(tv.getByText("Saved at this position: Not proven")).toBeVisible();
  expect(tv.getByRole("button")).toBeDisabled();
  expect(scene.children).toHaveLength(0);
});
