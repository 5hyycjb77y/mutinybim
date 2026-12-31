// Idea 180: ratings written as durations read into minutes, keeping the text as written.
import { findDurationText, readDurationText } from "@permitzip/bim-units";

describe("readDurationText (idea 180)", () => {
  it("reads minutes and hours, written the ways ratings are written, and keeps the text", () => {
    expect(readDurationText("60 min")).toEqual({ s: "minutes", minutes: 60, source: "60 min", unit: "min" });
    expect(readDurationText("1 h")).toEqual({ s: "minutes", minutes: 60, source: "1 h", unit: "h" });
    expect(readDurationText(" 1-hour ")).toEqual({ s: "minutes", minutes: 60, source: " 1-hour ", unit: "h" });
    expect(readDurationText("1-1/2 hr")).toMatchObject({ s: "minutes", minutes: 90 });
    expect(readDurationText("1 1/2 hours")).toMatchObject({ s: "minutes", minutes: 90 });
    expect(readDurationText("90-minute")).toMatchObject({ s: "minutes", minutes: 90, unit: "min" });
    expect(readDurationText(".5 hr")).toEqual({ s: "minutes", minutes: 30, source: ".5 hr", unit: "h" });
    expect(readDurationText(".75-hour")).toMatchObject({ s: "minutes", minutes: 45 });
    expect(readDurationText(".75")).toEqual({ s: "no_unit", number: 0.75, source: ".75" });
    expect(readDurationText(". hr").s).toBe("unreadable");
    expect(readDurationText("2HR")).toMatchObject({ s: "minutes", minutes: 120 });
    expect(readDurationText("3/4 hr")).toMatchObject({ s: "minutes", minutes: 45 });
  });

  it("never guesses the unit of a bare number, and never reads unknown as zero", () => {
    expect(readDurationText("90")).toEqual({ s: "no_unit", number: 90, source: "90" });
    expect(readDurationText(2)).toEqual({ s: "no_unit", number: 2, source: "2" });
    expect(readDurationText("")).toEqual({ s: "blank" });
    expect(readDurationText(undefined)).toEqual({ s: "blank" });
    expect(readDurationText("rated")).toEqual({ s: "unreadable", source: "rated" });
    expect(readDurationText("1 m")).toEqual({ s: "unreadable", source: "1 m" });
    expect(readDurationText("1/0 h")).toEqual({ s: "unreadable", source: "1/0 h" });
  });

  it("rejects structured cells and underflow without inventing a zero-minute rating", () => {
    expect(readDurationText({ toString: "1 hour" }).s).toBe("unreadable");
    expect(readDurationText(Object.create(null)).s).toBe("unreadable");
    expect(readDurationText("0." + "0".repeat(350) + "1 h").s).toBe("unreadable");
    expect(readDurationText("0 min")).toMatchObject({ s: "minutes", minutes: 0 });
  });

  it("rejects incomplete or overflowing durations", () => {
    for (const text of ["60-", "1.5 1/2 hr", "9".repeat(307) + " hours", "1/" + "9".repeat(310) + " min"]) {
      expect(readDurationText(text)).toEqual({ s: "unreadable", source: text });
    }
  });
});

describe("findDurationText", () => {
  const minutes = (text: string) => { const r = findDurationText(text); return r.s === "minutes" ? r.minutes : r.s; };

  it("reads a duration on its own exactly as readDurationText does", () => {
    for (const text of ["60 min", "1 h", "1-1/2 hr", "3/4 hr", "90-minute", "90", "", "rated", "1-1/0 hr", "0 min", "8 min"]) expect(findDurationText(text)).toEqual(readDurationText(text));
    for (const value of [undefined, null, 2, {}]) expect(findDurationText(value)).toEqual(readDurationText(value));
  });

  it.each<[string, number]>([
    ["2-hour shaft enclosure", 120], ["2 hr per UL U415", 120], ["rated 2 hr", 120], ["2-1/2 hr per UL U415", 150], ["2 1/2-hour shaft", 150],
    ["rated 3/4 hr", 45], ["rated 1.5 hr.", 90], ["(2 HR) shaft", 120], ["UL 263, 2 hr", 120], ["UL 263 2 hr", 120], ["shaft - 2 hr", 120], ["W-12, 2 hr", 120],
    ["2 hr, 2 layers each side", 120], ["2 hr (120 min) shaft", 120], ["2 hr / 120", 120], ["2 hr, 2026", 120], ["90-minute enclosure", 90], ["rated 90 min", 90], ["90 min fire rated wall", 90],
  ])("finds the one duration in %j", (text, want) => {
    expect(findDurationText(text)).toMatchObject({ s: "minutes", source: text });
    expect(minutes(text)).toBe(want);
  });

  it.each([
    // Two different durations, whole or shared between two numbers.
    "1 hr walls, 2 hr shaft", "F 2 hr, T 1 hr", "1 hr 30 min", "1-2 hr", "1 to 2 hr", "1 or 2 hour", "between 1 and 2 hr", "1, 2 or 3 hr", "1/2 or 3/4 hr", "2 hr or 3", "2 hr 30", "2 and 1/2 hr", "two and 1/2 hr", "1 2 hr", "2 hr, 90 min",
    // A number cut out of something longer.
    "1,5 hr wall", "rated 1-1/0 hr", "rated 1.5 1/2 hr", "1\u20131/2 hr wall", "1\u20442 hr wall", "2\u00bd hr wall", "U415 hr wall", "-2 hr wall", "2h30 wall",
    // Not a time.
    "2 hose streams", "5 horizontal joints", "5/8 min gypsum", "6 min. concrete cover", "90 rated", "two hours", "300 hr wall",
  ])("gives none for %j", (text) => {
    expect(minutes(text)).toBe("unreadable");
  });
});
