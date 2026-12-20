/** @jest-environment node */
import { builtinPartType, PARTS_SAVED_SLIDER_FEATURE, savedSliderStatus } from "../src";
import { Log, twoLevels } from "./a13a-fixtures";

function layout() {
  const m = twoLevels();
  const template = builtinPartType("builtin:plumbing-lavatory@1");
  if (!template) throw Error("Missing fixture type");
  const partType = { ...template.definition, datumFrames: [{ name: "Axis", originMm: [0, 0, 0], yawDeg: 0 }] };
  for (const partId of ["guide", "shoe"]) {
    m.ok({ type: "place_part", partId, typeId: "fixture-type", partType, levelId: "L1", position: { x: 0, y: 0 } });
  }
  return m;
}

const save = { type: "set_straight_slider", childId: "shoe", attachment: {
  format: "mutiny.straight-slider.v1", parent: { partId: "guide", frame: "Axis" }, childFrame: "Axis",
  from: { name: "Home", travelMm: 0 }, to: { name: "Out", travelMm: 2000 }, parked: "Home",
} };

test("a saved slide reopens, parks and undoes without loading a motion engine", () => {
  const m = layout();
  m.ok(save);
  const reopened = new Log(JSON.parse(JSON.stringify(m.head)));
  const change = reopened.ok({ type: "park_straight_slider", childId: "shoe", at: "Out" });
  expect(savedSliderStatus(reopened.head, "shoe")).toMatchObject({ state: "aligned", actual: { position: { x: 2000 } } });
  reopened.ok({ type: "undo", revision: change.revision });
  expect(savedSliderStatus(reopened.head, "shoe")).toMatchObject({ state: "aligned", actual: { position: { x: 0 } } });
});

test("old peers and missing frames cannot save, copies detach and a guide in use cannot disappear", () => {
  const m = layout();
  expect(m.refused(save, f => f !== PARTS_SAVED_SLIDER_FEATURE)).toMatch(/version/);
  expect(m.refused({ ...save, attachment: { ...save.attachment, childFrame: "Gone" } })).toMatch(/missing-frame/);
  m.ok(save);
  m.ok({ type: "copy_elements", ids: ["shoe"], newIds: ["other"], delta: { x: 1, y: 0 } });
  expect(savedSliderStatus(m.head, "other").state).toBe("absent");
  expect(m.refused({ type: "delete_elements", ids: ["guide"], policy: "refuse" })).toMatch(/slider/);
});
