// @mutinybim-bare-kernel: checked receipt summaries remain distinct from per-pose evidence.
import { readSlide, sampleSlide } from "../bookcase-playback";
import { DEFAULT_CARD_INPUTS } from "../bookcases-card-model";
import { savedSlides } from "./bookcase-report";

it.each([1, 2])("preserves valid whole-stroke summaries in basis v%i", version => {
  const report = savedSlides();
  report.bookcaseCardBasis.version = version;
  const tv = report.options[0].movers[0];
  if (version === 2) tv.travelMm = tv.parkedToClosed.clearBeforeMm = 1365.25;
  tv.fix_plug.contacts[0].enterMm = 600;
  tv.fix_plug.contacts[0].exitMm = 600;
  const get = (mode: "recessed" | "plug") => readSlide(report, DEFAULT_CARD_INPUTS, "tv", mode)!;
  expect(get("recessed").state).toBe("clear");
  expect(sampleSlide(get("recessed"), 1)).toEqual({ dyMm: 1365.25, status: "clear" });
  expect(get("plug").state).toBe("blocked");
  expect(sampleSlide(get("plug"), (version === 1 ? 0.75 : 600 / 1365.25)).status)
    .toBe(version === 1 ? "not-proven" : "blocked");
  Object.assign(tv.parkedToClosed, { unresolved: ["unseen"] });
  expect(readSlide(report, DEFAULT_CARD_INPUTS, "tv", "recessed")).toBeUndefined();
});
