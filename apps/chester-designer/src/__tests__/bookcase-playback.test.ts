// @mutinybim-bare-kernel: read the JSON envelope, never install a checker or run Moves.
import { DEFAULT_CARD_INPUTS as input } from "../bookcases-card-model";
import { readSlide, sampleSlide } from "../bookcase-playback";
import { savedSlides } from "./bookcase-report";

const getTV = (report: unknown) => readSlide(report, input, "tv", "recessed");
it("interpolates opposite signed A2 strokes independently of the over-travel run", () => {
  const report = savedSlides();
  expect(sampleSlide(getTV(report), 0.25)).toEqual({ dyMm: 341.325, status: "clear" });
  expect(sampleSlide(readSlide(report, input, "book", "recessed"), 1)).toEqual({ dyMm: -1365.3, status: "clear" });
  expect(sampleSlide(getTV(report), 1).dyMm).toBe(1365.3);
});

it("uses the selected receptacle's saved prefix and inclusive contacts, never an inferred clear gap", () => {
  const report = savedSlides(), slider = readSlide(report, input, "tv", "plug");
  expect([0, 500, 600, 650, 700, 750, 1365.3].map(mm => sampleSlide(slider, mm / 1365.3).status))
    .toEqual(["clear", "not-proven", "blocked", "blocked", "blocked", "not-proven", "not-proven"]);
  expect(sampleSlide(getTV(report), 650 / 1365.3).status).toBe("clear");
});

it("rejects missing, stale, duplicate, invalid or sampled data", () => {
  const report = savedSlides(), mover = report.options[0].movers[0];
  expect(sampleSlide(getTV(undefined), 0).status).toBe("not-proven");
  expect(sampleSlide(getTV(report), NaN).status).toBe("not-proven");
  expect(sampleSlide(getTV(report), -0.1).status).toBe("not-proven");
  expect(readSlide(report, { ...input, openingWidth: 51 }, "tv", "recessed")).toBeUndefined();
  expect(getTV({ ...report, options: [...report.options, ...report.options] })).toBeUndefined();
  mover.world.y = -1;
  expect(getTV(report)).toBeUndefined();
  mover.world.y = 1;
  mover.travelMm -= 1;
  expect(getTV(report)).toBeUndefined();
  expect(getTV({ ...report, options: [{ key: "B", movers: [{ poses: [{ state: "clear" }] }] }] })).toBeUndefined();
});

it("rejects contradictory clear evidence, a bare summary and malformed intervals", () => {
  const report = savedSlides(), m = report.options[0].movers[0];
  for (const patch of [{ unresolved: ["unknown"] }, { firstContactMm: 0 }, { clearBeforeMm: 900 },
    { contacts: [{ enterMm: 0, exitMm: 1 }] }, { contacts: undefined }, { state: "not-proven" }]) {
    const changed = { ...m, parkedToClosed: { ...m.parkedToClosed, ...patch } };
    expect(sampleSlide(getTV({ ...report, options: [{ key: "A2", movers: [changed] }] }), 1).status).toBe("not-proven");
  }
  m.fix_plug.contacts[0].exitMm = 100;
  expect(sampleSlide(readSlide(report, input, "tv", "plug"), 0).status).toBe("not-proven");
});
