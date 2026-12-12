// SPDX-License-Identifier: Apache-2.0
import { act, fireEvent, render, within } from "@testing-library/react";
import { asRevision, type ModelState } from "@permitzip/bim-kernel";
import { MutinyThemeProvider } from "@permitzip/bim-ui";
import { renderChanges, unmountChanges } from "../changes-card";
import { designChanges, originalMap, type Change } from "../design-changes";
import { boot, House, partTypeFor } from "../house";
import { WorkSequence, type SequenceViewer } from "../sequence-card";
import { draftSteps, liveIds, schedule } from "../sequence";
import { blankKitchen } from "./kitchen-compare-fixture";

beforeAll(async () => { await boot(); });
afterEach(() => { act(() => unmountChanges()); });

function fixture() {
  const createWall = (elementId: string, y: number) => ({
    type: "create_element", elementId, kind: "wall", levelId: "L1",
    placement: { kind: "line", start: { x: 0, y }, end: { x: 3000, y } },
  });
  const house = new House(blankKitchen());
  const setup = house.apply([
    { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 },
    createWall("old-wall", 0), createWall("pending-wall", 3000),
    { type: "create_ceiling", ceilings: [{ ceilingId: "old-ceiling", levelId: "L1", heightMm: 2500,
      outline: [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 3000 }, { x: 0, y: 3000 }] }] },
  ], "base");
  expect(setup.ok).toBe(true);
  const base = house.raw;
  expect(house.apply([
    { type: "delete_elements", ids: ["old-wall", "old-ceiling", "pending-wall"] },
    createWall("new-wall", 3000),
  ], "revise walls and ceiling").ok).toBe(true);
  expect(house.place(partTypeFor("Case", "box", .5, .5, 1, 0), { x: 0, y: 0 }, 0, "BC-REVIEW").ok).toBe(true);
  const now = house.raw, map = originalMap(base);
  return { base, now, map, rows: designChanges(base, now, map, map) };
}

test("mixed native edit retains unknown/removed evidence, waits on the slowest rough-in and numbers the DAG", () => {
  const { base, now, rows } = fixture();
  const changedRows: Change[] = [
    ...rows, { group: "Other geometry", id: "unknown-id", text: "Unrecognised link" },
    { group: "Breakers", text: "Map only" },
  ];
  const steps = draftSteps(changedRows, base, now);
  const plan = schedule(steps.map((s) => ({ ...s, days: ({ electrical: 2, plumbing: 5, hvac: 3 } as Record<string, number>)[s.id] ?? 1 })));
  expect(plan.map((s) => [s.id, s.start, s.end])).toEqual([
    ["review", 0, 1], ["walls", 1, 2], ["ceiling", 2, 3],
    ["electrical", 3, 5], ["hvac", 3, 6], ["plumbing", 3, 8],
    ["inspect", 8, 9], ["close", 9, 10], ["finish", 10, 11], ["bookcases", 11, 12],
  ]);
  expect(plan.find((s) => s.id === "review")!.changes.map((r) => r.id)).toEqual(["unknown-id"]);
  expect(plan.find((s) => s.id === "walls")!.changes.map((r) => r.id)).toEqual(["old-wall", "pending-wall"]);
  const power = plan.find((s) => s.id === "electrical")!;
  expect(power.changes.some((r) => r.text === "Map only")).toBe(true);
  expect(liveIds([...power.changes, ...power.changes], now)).toEqual(["new-wall"]);
  expect(liveIds(plan[1]!.changes, now)).toEqual([]);
});

test("removed and missing steps never reach viewer; a rejected frame announces no body, not a success", async () => {
  const { base, now, rows } = fixture();
  const viewer = {
    frameElements: jest.fn<ReturnType<SequenceViewer["frameElements"]>, Parameters<SequenceViewer["frameElements"]>>()
      .mockResolvedValueOnce(false).mockResolvedValueOnce(true),
    setGroupSelection: jest.fn(),
  };
  const { container } = render(<MutinyThemeProvider>
    <WorkSequence base={base} now={now} rows={[...rows, { group: "Other geometry", id: "not-in-either", text: "Missing review piece" }]} viewer={viewer} />
  </MutinyThemeProvider>);
  const q = within(container);
  fireEvent.click(q.getByText("Draft work sequence"));
  expect(q.getByText(/Missing review piece.*Removed or missing/)).toBeInTheDocument();
  for (const step of [/Verify scope/, /Demo · walls/, /Demo · ceiling/]) {
    const b = q.getByRole("button", { name: step });
    expect(b).toBeDisabled();
    fireEvent.click(b);
  }
  expect(viewer.frameElements).not.toHaveBeenCalled();
  await act(async () => fireEvent.click(q.getByRole("button", { name: /Rough-in · power/ })));
  expect(viewer.frameElements).toHaveBeenLastCalledWith(["new-wall"], false);
  expect(viewer.setGroupSelection).not.toHaveBeenCalled();
  expect(q.getByRole("status")).toHaveTextContent(/No visible bodies/);
  await act(async () => fireEvent.click(q.getByRole("button", { name: /Rough-in · power/ })));
  expect(viewer.setGroupSelection).toHaveBeenLastCalledWith(new Set(["new-wall"]));
  const details = q.getByText("Draft work sequence").closest("details")!;
  details.open = false;
  fireEvent(details, new Event("toggle"));
  expect(viewer.setGroupSelection).toHaveBeenLastCalledWith(null);
  expect(q.getByRole("status")).toBeEmptyDOMElement();
});

test("duration edits affect only the draft; model revision and leaving Changes restore defaults", async () => {
  const { base, now, map } = fixture();
  const viewer = { frameElements: jest.fn().mockResolvedValue(true), setGroupSelection: jest.fn() };
  const host = document.createElement("div");
  document.body.append(host);
  const renderAt = (next: ModelState) => act(() => renderChanges(host, { base, now: next, map, differentBase: false, viewer }));
  const draft = () => within(host.querySelector<HTMLElement>(".work-sequence")!);
  const days = () => draft().getByLabelText(/Rough-in · water.*placeholder days/);
  const inspectionTiming = () => draft().getByRole("button", { name: /Inspections/ }).parentElement!.textContent;
  const open = () => fireEvent.click(within(host).getByText("Draft work sequence"));
  renderAt(now);
  open();
  const before = JSON.stringify(now);
  const short = inspectionTiming();
  fireEvent.change(days(), { target: { value: "1.5" } });
  expect(draft().getByRole("alert")).toHaveTextContent(/whole days/);
  expect(draft().queryByRole("img")).toBeNull();
  fireEvent.change(days(), { target: { value: "365" } });
  expect(days()).toHaveValue(365);
  expect(inspectionTiming()).not.toBe(short);
  expect(inspectionTiming()).toMatch(/Day 368/);
  expect(JSON.stringify(now)).toBe(before);
  await act(async () => fireEvent.click(draft().getByRole("button", { name: /Rough-in · power/ })));
  expect(viewer.setGroupSelection).toHaveBeenLastCalledWith(new Set(["new-wall"]));
  renderAt({ ...now, revision: asRevision(Number(now.revision) + 1) });
  expect(viewer.setGroupSelection).toHaveBeenLastCalledWith(null);
  open();
  expect(days()).toHaveValue(1);
  expect(inspectionTiming()).toBe(short);
  fireEvent.change(days(), { target: { value: "4" } });
  act(() => unmountChanges());
  renderAt(now);
  open();
  expect(days()).toHaveValue(1);
  host.remove();
});
