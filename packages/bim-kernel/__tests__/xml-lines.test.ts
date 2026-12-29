/** @jest-environment node */
import { parseXml, XML_LIMITS } from "../src";

describe("parseXml", () => {
  it("keeps the line each element starts on, through comments, CDATA, tags split over lines and Windows line ends", () => {
    const root = parseXml('<?xml version="1.0"?>\r\n<a>\r\n  <!-- one\r\n two -->\r\n  <b\r\n    x="1"/><c><![CDATA[\r\n]]><d/></c>\r\n</a>');
    const at = (el: ReturnType<typeof parseXml>): unknown[] => [el.name, el.line, ...el.children.map(at)];
    expect(at(root)).toEqual(["a", 2, ["b", 5], ["c", 6, ["d", 7]]]);
  });

  it("names the line of a reference it won't read, and of a document type it won't open", () => {
    expect(() => parseXml("<a>\n<b>&secret;</b></a>")).toThrow(/entity declarations aren't read \(line 2\)/);
    expect(() => parseXml('<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>')).toThrow(/document type declaration/);
  });

  it("tracks a long minified row through a newline and a multi-line attribute error", () => {
    const row = "<p/>".repeat(10_000);
    const root = parseXml(`<r>${row}\n<p/></r>`);
    expect(root.children[9_999]?.line).toBe(1);
    expect(root.children[10_000]?.line).toBe(2);
    expect(() => parseXml(`<r>${row}\n<p x="one\n&unknown;"/></r>`)).toThrow(/line 3/);
  });

  it("takes a caller's own limits", () => {
    expect(() => parseXml("<a><b/><b/></a>", { ...XML_LIMITS, maxElements: 2 })).toThrow(/more than 2 elements/);
  });

  it("refuses invalid limits instead of silently disabling parser caps", () => {
    for (const key of ["maxDepth", "maxElements", "maxTextChars"] as const) {
      for (const value of [NaN, Infinity, -Infinity, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, undefined as unknown as number]) {
        expect(() => parseXml("<a/>", { ...XML_LIMITS, [key]: value })).toThrow(/positive safe integers/);
      }
    }
  });
});
