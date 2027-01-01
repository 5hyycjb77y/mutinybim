// SPDX-License-Identifier: Apache-2.0
// A written fire rating is read right or not at all: a low or a high reading would let the wrong listing pass.
import { ratingHours } from "../src";

/** One duration, written the ways people write it, and its hours. */
const ONE: readonly (readonly [string, number])[] = [
  ["1 hr", 1], ["1hr", 1], ["1-hr", 1], ["1 HR", 1], ["1 h", 1], ["1 hour", 1], ["2-hour", 2], ["2 hrs", 2], ["2HR", 2], ["3 hours", 3], ["4 hr", 4],
  ["1.5 hr", 1.5], ["0.75 h", 0.75], [".5 hr", 0.5], ["1/2 hr", 0.5], ["3/4 hr", 0.75], ["1-1/2 hr", 1.5], ["1 1/2 hr", 1.5], ["2-1/2 hr", 2.5], ["2 1/2-hour", 2.5], ["1-3/4 hr", 1.75],
  ["90 minute", 1.5], ["90-minute", 1.5], ["45 minutes", 0.75], ["120 minutes", 2],
];
/** Words that go round a rating and say nothing about how long it is. */
const AROUND: readonly (readonly [string, string])[] = [
  ["", ""], ["rated ", ""], ["fire rated ", ""], ["Rating: ", ""], ["FRR ", ""], ["fire-resistance rating of ", ""], ["minimum ", ""], ["not less than ", ""], ["(", ") shaft"], ["shaft - ", ""],
  ["UL U419, ", ""], ["UL 263 ", ""], ["", " shaft enclosure"], ["", " rated wall"], ["", " fire-rated floor/ceiling assembly"], ["", " minimum"], ["", " per UL U415"], ["", " per UL Design No. U415"], ["", ", ASTM E119"], ["", " (UL 263)"], ["", " per IBC 713.4"], ["", "."],
  ["(E) ", " wall"], ["FIRE RATING = ", ""], ["", " @ corridor"], ["", " smoke barrier"], ["", " typ."], ["", "/UL U305"], ["", ", UL #U305"], ["", " UL DES. U305"], ["", " load bearing"],
];
/** What makes two numbers out of one rating, or one rating out of two numbers. */
const BETWEEN = [" ", "  ", "-", " - ", "\u2010", "\u2011", "\u2012", "\u2013", " \u2013 ", "\u2014", "\u2212", "/", " / ", "\u2044", ",", ", ", ";", "; ", ":", " + ", "+", " & ", "~", "..", "...", " to ", " or ", " and ", " and/or ", " thru ", " through ", " up to ", " plus ", " x ", "\n", " (", " [", " walls, ", " walls,", " walls/"];

describe("ratingHours", () => {
  it("reads one duration in the words that usually go with it", () => {
    for (const [text, hours] of ONE) for (const [before, after] of AROUND) expect([before + text + after, ratingHours(before + text + after)]).toEqual([before + text + after, hours]);
  });

  it.each<[string, number]>([
    ["2-hour shaft enclosure", 2], ["2 hr per UL U415", 2], ["2-1/2 hr per UL U415", 2.5], ["2 1/2-hour shaft", 2.5], ["rated 3/4 hr", 0.75], ["rated 1.5 hr.", 1.5], ["UL 263, 2 hr", 2], ["shaft - 2 hr", 2],
    ["2 hr (120 min) shaft", 2], ["120 min (2 hr)", 2], ["rated 90 min", 1.5], ["90 min fire rated wall", 1.5], ["60 min", 1], ["8 min", 8 / 60], ["0 hr", 0], ["2 hr. rated shaft", 2], ["2 hr, GA File No. WP 1070", 2], ["2 hr per W-L-1001", 2],
    ["2 hr min.", 2], ["min. 2 hr", 2], ["2 HR MIN", 2], ["(2 hr.)", 2], ["2 hr per UL U415 or U419", 2], ["2 hr per IBC Table 721.1(2)", 2], ["2 hr F-rating", 2], ["existing 1 hr wall", 1],
  ])("reads %j", (text, hours) => { expect(ratingHours(text)).toBeCloseTo(hours, 12); });

  // Ordinary wall notes: each of these has one rating and words that can't change it.
  it.each([
    "1 HR SMOKE BARRIER", "1-hour smoke partition", "1 HR RATED GYP. BD. PARTITION", "1 HR RATED GWB", "1 HR DRYWALL PARTITION", "1 HR FIREWALL", "1 HR AREA SEPARATION WALL", "1-hour rated shaft wall system", "1 HR, UL #U305", "1 HR UL DES. U305", "1 HR UL NO. U305", "1 HR/UL U305",
    "FIRE RATING = 1 HR", "1 HR F.R.", "1 HR F.R.R.", "1 HR TYP.", "1 HR RATED TYP", "1 HR TYPICAL", "1 HR LOAD BEARING", "1 HR NON-LOAD BEARING", "1 HR CONTINUOUS", "1 hr proposed", "(E) 1 HR WALL", "1 HR WALL (N)", "1 HR STORAGE ROOM", "1 HR @ CORRIDOR", "1 hr (Table 721.1(2))", "1 hr per code",
    "1 hr fire resistant", "1 HR WALL TYPE A", "1 hr rated, UL U305 or equal", "1 HR MTL. STUD PARTITIONS", "1 HR CONC. COLUMN", "1 HR HORIZONTAL ASSEMBLY",
  ])("reads %j as 1 hour", (text) => { expect(ratingHours(text)).toBe(1); });

  it("gives none for two durations, or a number beside one, however they are joined", () => {
    const wrong: unknown[] = [];
    const none = (text: string) => { const read = ratingHours(text); if (read !== null) wrong.push([text, read]); };
    const other = ["2 hr", "2hr", "2-hour", "30 min", "30 minutes", "30m", "30", "2", "1/2", "3/4 hr", "two hours", "two", "one-half hour", "half", "\u00bd", "a half"];
    for (const first of ["1 hr", "1-hour", "1h", "one hour", "one-hour", "two hours", "3 hr"]) for (const join of BETWEEN) for (const second of other) for (const after of ["", " shaft", " per UL U415"]) none(first + join + second + after);
    // A bare first number. "1 1/2 hr" and "1-1/2 hr" are one rating.
    for (const first of ["1", "one", "3", "1/2"]) for (const join of BETWEEN) for (const second of ["2 hr", "2-hour", "90 min", "two hours"]) for (const before of ["", "rated ", "between "]) {
      // Written like that it is half an hour, not one or two.
      if (first + join + second === "1/2 hr" || first + join + second === "1/2-hour") continue;
      none(before + first + join + second);
    }
    // A hyphen other than the plain one, inside a mixed number.
    for (const join of BETWEEN.filter((j) => !/^(\s+|-)$/.test(j))) for (const after of ["", " shaft"]) none(`2${join}1/2 hr${after}`);
    expect(wrong).toEqual([]);
  });

  it.each([
    // Hours and minutes together.
    "two hours 30 minutes", "one hour and 30 minutes", "two-hour 30-minute", "2 hours, 30 minutes", "2h 30m", "2 hr 30m", "2h30", "1:30 hr", "1:30 hr shaft", "1 hr 60 min", "1 hr thirty min", "thirty min. 2 hr", "2 hr min 30", "2 hours and a half", "2 and a half hr", "2 hr 1/2",
    // Two numbers over a slash are two ratings, or a slip for 1-1/2.
    "2/2 hr", "3/2 hr", "2/1 hr", "0/1 hr", "1/3 hr", "2/3 hr", "F/T 2/2 hr", "F/T 1/2 hr", "11/2 hr", "1 3/2 hr", "1-2/3 hr", "1 hr/2 hr", "rated 2/2 hr",
    // A slash pair after two things can be one rating for each.
    "Wall/floor 1/2 hr", "walls/floors 3/4 hr", "walls and floors 1/2 hr", "1/2 hr wall/floor", "1/2 hr floor/ceiling/wall", "3/4 hr walls and floors",
    // The signs and words above, with something else beside them.
    "1 = 2 hr", ">= 1 hr", "!= 1 hr", "=/= 1 hr", "rating=1 hr", "1 hr @ 2", "1 hr #2", "1 hr/2", "1 hr/U3051", "UL U305/1 hr", "1 hr/wall", "1 hr smoke, two fire", "1 hr table 2", "1 hr (two)", "1 hr or equal to two", "1 hr both sides", "1 hr, both sides",
    // Ranges and limits.
    "1-2 hr", "1 thru 2 hr", "1 through 2 hr", "1 up to 2 hr", "1~2 hr", "1 to 2 hr", "up to 2 hr", "less than 2 hr", "2 hr or less", "2 hr maximum", "over 1 hr", "under 2 hr", "<2 hr", ">1 hr", "\u22651 hr", "1 hr+", "1+ hr", "~1 hr", "\u00b11 hr", "about 2 hr", "not 2 hr", "2 hr not required",
    // Numbers that follow.
    "1 hr or 2 as shown", "1 hr 30 rated", "1 hr 30 per UL", "2 hr or 3", "2 hr / 120", "2 hr, 2026", "2 hr, 2 layers each side", "1 hr each side", "1 hr per layer", "double 1 hr", "2x 1 hr", "(2) 1 hr", "W-12, 2 hr", "U419-2 hr", "1 hr F120", "REI 120 1 hr",
    // A number cut out of something longer, or written in other signs.
    "1,5 hr", "1,5 hr wall", "1 .5 hr", "1. 5 hr", "rated 1-1/0 hr", "rated 1.5 1/2 hr", "1\u20442 hr", "2\u00bd hr", "2 \u00bd hr wall", "U415 hr wall", "-2 hr", "-2 hr wall", "- 2 hr wall", "\u22122 hr", "\u0661 1 hr", "\uff12 1/2 hr", "2\u200b1/2 hr", "l/2 hr", "2_1/2 hr", "2' 1/2 hr", "2- 1/2 hr", "2 -1/2 hr", "2 - 1/2 hr shaft", "2 hr -", "2 hr/",
    // Not a time, or minutes that are more likely a minimum.
    "2 hose streams", "5 horizontal joints", "5/8 min", "5/8 min gypsum", "1-1/2 min", "2 min", "2 min.", "rated 2 min", "6 min. concrete cover", "fire rating, 6 min concrete", "rated 10 min. concrete", "90 rated", "two hours", "300 hr wall", "2", "90", "rated", "", "  ",
  ])("gives none for %j", (text) => { expect(ratingHours(text)).toBeNull(); });

  it("takes long text without slowing down", () => {
    const t0 = Date.now();
    for (const text of ["1 ".repeat(20_000) + "x", "1-".repeat(20_000), " ".repeat(40_000) + "2 hr" + " ".repeat(20_000) + "x", "UL ".repeat(20_000), "shaft ".repeat(20_000) + "2"]) expect(ratingHours(text)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(2_000);
  });
});
