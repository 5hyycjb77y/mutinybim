// @mutinybim-bare-kernel: exercise the real JSON writer + reader, not the external Moves checkout.
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { act, fireEvent, screen, within } from "@testing-library/react";
import * as THREE from "three";
import { renderBookcases, unmountBookcases } from "../bookcases-card";
import { DEFAULT_CARD_INPUTS } from "../bookcases-card-model";
import { readSlide, sampleSlide } from "../bookcase-playback";

function roundTrip() {
  const dir = mkdtempSync(join(tmpdir(), "bookcase-writer-"));
  try {
    // Stand in only for the external checkout. No private model or geometry solver.
    const adapter = (name: string, code: string) => {
      const src = join(dir, "packages", name, "src");
      mkdirSync(src, { recursive: true });
      writeFileSync(join(src, "index.ts"), code);
    };
    writeFileSync(join(dir, "package.json"), '{"type":"module"}');
    adapter("bim-first-party", "export function installFirstPartyAddOns() {}");
    adapter("bim-kernel", "export {}");
    adapter("bim-lint", `export function checkStraightMove(model, { toMm }) {
      const base = { firstContactMm: null, coverage: [] };
      return !model.plug ? { ...base, state: "clear", contacts: [], unresolved: [], clearBeforeMm: toMm } :
        { ...base, state: "blocked", clearBeforeMm: 500.06, unresolved: ["unknown"],
          contacts: [{ obstacleId: "plug", enterMm: 600.021, exitMm: 600.039 }] };
    }`);
    const partId = "part-bc-a2-front";
    for (const plug of [true, false]) {
      writeFileSync(join(dir, plug ? "plug.json" : "base.json"), JSON.stringify({
        elements: { [partId]: { id: partId, kind: "part", rotationDeg: 0 } }, plug,
      }));
    }
    writeFileSync(join(dir, "bookcases-v2.report.json"), JSON.stringify({
      room: { openingMm: [1320.8, 2000], jambs: [0, 1320.8], wallFaceX: 100, hallFaceX: 0 },
      options: [{ key: "A2", file: "base.json", variants: { plug: "plug.json" },
        leaves: [{ partId, sizeIn: [54.5, 8.5, 92.5] }, { partId: "part-bc-a2-back", sizeIn: [53.25, 8.5, 92.5] }],
        movers: [{ partId, mark: "BC-A2-TV", kind: "slide", axis: [0, 1, 0], travelMm: 1365.25, alone: true }] }],
    }));
    execFileSync(process.execPath, ["--import", "tsx", resolve(__dirname, "../../scripts/bookcases-travel.mts"),
      "--moves", dir, "--dir", dir, "--v2"], { stdio: "pipe" });
    return JSON.parse(readFileSync(join(dir, "bookcases-v2-travel.json"), "utf8"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

it("preserves the writer's unrounded stroke and evidence through JSON, slider and Three position", async () => {
  const report = roundTrip();
  const stroke = readSlide(report, DEFAULT_CARD_INPUTS, "tv", "plug")!;
  expect(stroke.travelMm).toBe(1365.25);
  expect(stroke.clearBeforeMm).toBe(500.06);
  expect(stroke.contacts).toEqual([{ enterMm: 600.021, exitMm: 600.039 }]);
  const at = (mm: number) => sampleSlide(stroke, mm / stroke.travelMm).status;
  expect([500.05, 500.08, 600, 600.03, 600.04].map(at)).toEqual(["clear", "not-proven", "not-proven", "blocked", "not-proven"]);
  const host = document.createElement("div"), scene = new THREE.Scene();
  document.body.append(host);
  try {
    act(() => renderBookcases(host, { scene, anchor: { x: 0, y: 0, floor: 0 }, frame: jest.fn(), invalidate: jest.fn() }));
    const file = { size: 4096, text: async () => JSON.stringify(report) };
    await act(async () => { fireEvent.change(screen.getByLabelText(/Load saved travel/), { target: { files: [file] } }); });
    fireEvent.change(screen.getByLabelText("Receptacle"), { target: { value: "plug" } });
    const tv = within(screen.getByRole("region", { name: "TV leaf" }));
    const scrub = (mm: number) => fireEvent.change(tv.getByRole("slider"), { target: { value: String(100 * mm / stroke.travelMm) } });
    scrub(500.08);
    expect(tv.getByText("Saved at this position: Not proven")).toBeVisible();
    const leaf = scene.children[0].children[0], prior = leaf.position.z;
    scrub(600.03);
    expect(tv.getByText("Saved at this position: Blocked")).toBeVisible();
    expect((prior - leaf.position.z) * 1000).toBeCloseTo(99.95, 8);
  } finally { act(() => unmountBookcases()); host.remove(); }
});
