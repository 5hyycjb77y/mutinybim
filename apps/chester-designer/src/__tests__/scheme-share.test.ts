// @mutinybim-bare-kernel: the recipient never needs a model
import { designShare, parseShareFile, parseShareLink, shareScheme } from "../share-format";
import { forkScheme, starterSchemes } from "../schemes";
import { example } from "./share-example";

test("old snapshots still read and reserialize without a scheme field", () => {
  const json = designShare("https://example.test", example).json;
  expect(parseShareFile(json)).toEqual(example);
  expect(json).not.toContain('"scheme"');
});

test("export only the design intent, never a custom name or an element ID", () => {
  const s = forkScheme(starterSchemes[3], "Private name", []);
  const d = { ...example, scheme: shareScheme(s) };
  const sent = designShare("https://example.test", d);
  if (sent.type !== "link") throw Error("Expected a compact link");
  expect(sent.json).not.toContain("Private name");
  expect(parseShareLink(new URL(sent.url).hash).scheme).toEqual({ name: "Custom design", edits: s.edits });
  expect(parseShareFile(designShare("https://example.test", d, 1).json)).toEqual(d);
  expect(() => parseShareFile(JSON.stringify({ ...d, scheme: s }))).toThrow();
  expect(() => parseShareFile(JSON.stringify({ ...d, scheme: { ...d.scheme, elementId: "x" } }))).toThrow();
  expect(() => parseShareFile(JSON.stringify({ ...d, scheme: { ...d.scheme, edits:
    d.scheme.edits.map((e, i) => i === 2 ? { ...e, x: 10 } : e) } }))).toThrow();
});
