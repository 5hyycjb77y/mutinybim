// @mutinybim-bare-kernel: purely declarative choices
import { editList, forkScheme, readGallery, starterSchemes, writeGallery } from "../schemes";

test("four independent, complete recipes, each in execution order", () => {
  expect(starterSchemes).toHaveLength(4);
  const [open, refresh, party, library] = starterSchemes;
  for (const s of starterSchemes) expect(editList.parse(s.edits)).toEqual(s.edits);
  expect(open.edits.slice(2, 5).map(e => e.value)).toEqual(["Island", "Remove", "v3b"]);
  expect(refresh.edits.slice(3, 5).map(e => e.value)).toEqual(["Keep", "v3a"]);
  expect(party.edits[5].value).toBe("Movie night");
  expect(library.edits[5].value).toBe("Reading nook");
  expect(() => editList.parse([...open.edits].reverse())).toThrow();
});

test("a renamed, edited fork round trips without mutating the original", () => {
  const original = starterSchemes[0], mine = forkScheme(original, "  A warmer room ", []);
  mine.edits[0].value = "Cedar slats";
  expect(original.edits[0].value).toBe("Warm lime plaster");
  let saved = "";
  writeGallery({ setItem: (_, value) => { saved = value; } }, [mine]);
  expect(readGallery(saved)).toEqual([mine]);
  expect(readGallery(saved)[0].name).toBe("A warmer room");
  expect(() => forkScheme(original, "open PLAN", [])).toThrow(/different/);
  expect(() => readGallery(JSON.stringify([mine, mine]))).toThrow(/different/);
  expect(() => readGallery(JSON.stringify([{ ...mine, elementId: "private" }]))).toThrow();
  expect(() => writeGallery({ setItem() { throw Error("Full"); } }, [mine])).toThrow("Full");
});
