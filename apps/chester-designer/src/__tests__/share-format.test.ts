// @mutinybim-bare-kernel: the recipient never starts the kernel.
import { designShare, parseShareFile, parseShareLink, MAX_LINK, type SharedDesign } from "../share-format";
import { example } from "./share-example";

const page = "https://example.test/designer/?unrelated=drop#old";

test("one JSON round-trips through either route, dropping the sender's query and fragment", () => {
  const sent = designShare(page, example);
  if (sent.type !== "link") throw Error("Expected a link");
  expect(sent.url).toMatch(/^https:\/\/example.test\/designer\/#design=/);
  expect(parseShareLink(new URL(sent.url).hash)).toEqual(example);
  expect(parseShareFile(sent.json)).toEqual(example);
  expect(designShare(page, example, sent.url.length)).toEqual(sent);
  expect(designShare(page, example, sent.url.length - 1)).toEqual({ type: "file", json: sent.json });
  expect(sent.url.length).toBeLessThan(MAX_LINK);
});

test("large files preserve the last reading", () => {
  const many: SharedDesign = { ...example, tape: Array(300).fill(example.tape[0]) };
  const sent = designShare(page, many);
  expect(sent.type).toBe("file");
  expect(parseShareFile(sent.json)).toEqual(many);
});

test("extra fields, missing data, invalid values and malformed fragments are refused", () => {
  for (const bad of [
    { ...example, site: {} }, { version: 1 }, { ...example, tape: [{ ...example.tape[0], measuredMm: -1 }] },
    { ...example, bookcases: { ...example.bookcases, report: {} } }, { ...example, selected: 1 },
    { ...example, rooms: [{ ...example.rooms[0], shape: [1, 1, 2] }] }, { ...example, version: 2 },
  ]) expect(() => parseShareFile(JSON.stringify(bad))).toThrow();
  for (const hash of ["#design=", "#design=%%%", "#design-file", "#design=AA"]) {
    expect(() => parseShareLink(hash)).toThrow();
  }
});
