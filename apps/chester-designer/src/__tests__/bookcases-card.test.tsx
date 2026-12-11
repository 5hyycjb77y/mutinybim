import { fireEvent, render, screen } from "@testing-library/react";
import { BookcasesCard } from "../bookcases-card";
import { bookcasePreview, DEFAULT_CARD_INPUTS, storedTravelStatus } from "../bookcases-card-model";

function fixture() {
  return { bookcaseCardBasis: { version: 1, openingMm: 1270, frontWallIn: 58, backWallIn: 60,
      depthIn: 10, tvWidthIn: 56.5, bookWidthIn: 55.25, heightIn: 92.5 },
    options: [{ key: "A2", movers: [
      { mark: "BC-A2-TV", travelMm: 1365.3, parkedToClosed: { state: "clear" }, fix_plug: { state: "blocked" } },
    ] }] };
}

describe("bookcase preview", () => {
  it("reuses option Av2 and handles different wall lengths independently", () => {
    const base = bookcasePreview(DEFAULT_CARD_INPUTS)!;
    expect([base.tv.spec.width, base.book.spec.width, base.tv.spec.depth, base.tv.spec.height]).toEqual([54.5, 53.25, 8.5, 92.5]);
    const widerBack = bookcasePreview({ ...DEFAULT_CARD_INPUTS, backWall: 60 })!;
    expect(widerBack.tv.spec.width).toBe(base.tv.spec.width);
    expect(widerBack.book.spec.width).toBe(base.book.spec.width + 4);
    const close = bookcasePreview({ ...DEFAULT_CARD_INPUTS, frontWall: 58 })!;
    expect(close.tv.spec.width).toBe(base.tv.spec.width + 2);
    expect(close.book.spec.width).toBe(base.book.spec.width - 1);
  });

  it("recomputes mass, average wheel load and reaction without inventing a viable design", () => {
    const empty = bookcasePreview({ ...DEFAULT_CARD_INPUTS, books: 0 })!;
    const deeper = bookcasePreview({ ...DEFAULT_CARD_INPUTS, depth: 10 })!;
    const loaded = bookcasePreview(DEFAULT_CARD_INPUTS)!;
    expect(loaded.book.fullLb).toBeGreaterThan(empty.book.fullLb);
    expect(loaded.book.emptyLb).toBe(empty.book.emptyLb);
    expect(loaded.book.averageWheelLb * 6).toBeCloseTo(loaded.book.fullLb);
    expect(deeper.tv.trackReactionLb).not.toBe(loaded.tv.trackReactionLb);
    expect(bookcasePreview({ ...DEFAULT_CARD_INPUTS, openingWidth: 80 })).toBeUndefined();
    expect(bookcasePreview({ ...DEFAULT_CARD_INPUTS, depth: NaN })).toBeUndefined();
  });

  it("shows results only for the matching stored snapshot, leaf, stroke and receptacle", () => {
    const input = { openingWidth: 50, frontWall: 58, backWall: 60, depth: 10, books: 12 };
    const report = fixture(); // test-only synthetic dimensional snapshot
    expect(storedTravelStatus(report, input, "tv", "recessed")).toBe("clear");
    expect(storedTravelStatus(report, input, "tv", "plug")).toBe("blocked");
    expect(storedTravelStatus(report, input, "book", "recessed")).toBe("not-proven");
    expect(storedTravelStatus(report, { ...input, depth: 9 }, "tv", "recessed")).toBe("not-proven");
    report.options[0].movers[0].travelMm -= 1;
    expect(storedTravelStatus(report, input, "tv", "recessed")).toBe("not-proven");
    expect(storedTravelStatus({ options: report.options }, input, "tv", "recessed")).toBe("not-proven");
    expect(storedTravelStatus(null, input, "tv", "recessed")).toBe("not-proven");
  });

  it("scrubs each plan independently and marks absent evidence not proven", () => {
    render(<BookcasesCard />);
    const sliders = screen.getAllByRole("slider");
    fireEvent.change(sliders[0], { target: { value: "100" } });
    expect(sliders[0]).toHaveAttribute("aria-valuetext", "Closed");
    expect(sliders[1]).toHaveAttribute("aria-valuetext", "Parked");
    expect(screen.getAllByText("Stored full-stroke result: Not proven")).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Receptacle"), { target: { value: "plug" } });
    expect(screen.getByText(/projecting plug can enter/)).toBeVisible();
  });
});
