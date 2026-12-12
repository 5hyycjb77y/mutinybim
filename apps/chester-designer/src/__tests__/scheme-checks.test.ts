import { badges, checkScheme, fromResults } from "../scheme-checks";
import { blankKitchen } from "./kitchen-compare-fixture";
import { originalMap } from "../design-changes";

test("checking one design cannot supply a missing result to a neighbour", () => {
  const evidence = fromResults({
    Ceiling: { status: "No flags", detail: "Bounded" },
    "House load": { status: "Over", detail: "Over service" },
    Clearances: { status: "Review", detail: "No limits" },
  });
  expect(badges(evidence).map(r => r.status)).toEqual(["fail", "pass", "not proven", "not proven", "not proven", "not proven"]);
  expect(badges().every(r => r.status === "not proven")).toBe(true);
});

test("the empty model has no egress, geometry, Moves or load proof", () => {
  const model = blankKitchen();
  const evidence = checkScheme(model, originalMap(model), null);
  expect(badges(evidence).every(r => r.status === "not proven")).toBe(true);
  expect(checkScheme(model, originalMap(model), null, "fail").Clearances?.status).toBe("fail");
});
