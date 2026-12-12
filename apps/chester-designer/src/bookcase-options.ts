import type { LeafSpec } from "./bookcases";
import report from "./bookcase-option-report.json";

// Generated independently of the app's editable A2 controls, Share and travel
// receipts. See scripts/bookcase-option-report.mjs. Numbers are inches, lb and g.
export type BookcaseVersion = "v2b" | "v3a" | "v3b";
export type WidthBasis = "model" | "tape";
export type LeafReport = typeof report.v2b.tv;
export const reportRevision = report.revision;

export function bookcaseOption(version: BookcaseVersion, basis: WidthBasis) {
  const data = version === "v2b" ? report.v2b : report[basis][version];
  function spec(key: "tv" | "book"): LeafSpec {
    // Never expose the shared report's nested arrays to a downstream builder.
    const defaults = structuredClone(report.leafDefaults[key]);
    const [low, high] = defaults.booksPerFt;
    return {
      ...defaults, id: version + "-" + key, label: key === "tv" ? "TV leaf" : "Book leaf",
      width: data[key].width, tvOffset: data[key].tvOffset, booksPerFt: [low, high],
      bumper: key === "tv" ? 1 : -1,
    };
  }
  return {
    version, basis, tv: spec("tv"), book: spec("book"), data: structuredClone(data),
    clearIn: data.opening + Math.min(0, data.tvGap) + Math.min(0, data.bookGap),
  } as const;
}
export type BookcaseOption = ReturnType<typeof bookcaseOption>;
