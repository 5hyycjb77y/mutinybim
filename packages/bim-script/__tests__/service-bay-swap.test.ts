/**
 * @jest-environment node
 *
 * The service bay example: each trade's answer with pump A, after the swap to pump B, and back again.
 * Statuses, and the numbers docs/review/service-bay/cases.py works by hand. Not every digit.
 */
import { DEFAULT_SETTINGS, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { SERVER_FEATURES } from "@permitzip/bim-sync";
import serviceBaySwap from "../examples/service-bay-swap";
import { building, checks, equipment, runScript, sliceModel, units } from "../src";

interface Answer { readonly status: string; readonly says: string; readonly numbers?: Readonly<Record<string, number | string>>; readonly call?: string; readonly limits?: string }
type Answers = Readonly<Record<string, Answer>>;

const empty: ModelState = { modelId: "service-bay", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
const statuses = (answers: Answers) => Object.fromEntries(Object.entries(answers).map(([name, a]) => [name, a.status]));

async function run(pump: "A" | "B", script: typeof serviceBaySwap = serviceBaySwap) {
  const out = await runScript(script, { slice: sliceModel(empty, script.manifest.reads, [], SERVER_FEATURES), values: { pump }, scriptHash: "service-bay-swap" });
  if (out.kind !== "edits") throw new Error(`Expected edits, got ${out.kind}`);
  const report = new Map(out.report?.map((r) => [r.label, r.value]));
  return { out, a: report.get("With pump A") as Answers, b: report.get("With pump B") as Answers, swap: report.get("The swap"), wholeBay: report.get("The whole bay with pump A") as readonly string[] };
}

const QUIET = { "Power: motor circuit": "reading", Structure: "reading", Loop: "not known", Energy: "not known", Commissioning: "not known", "Fire protection": "not known", Lifting: "not known" };

describe("service-bay-swap", () => {
  let bay: Awaited<ReturnType<typeof run>>;
  beforeAll(async () => {
    installFirstPartyAddOns();
    bay = await run("B");
  }, 120_000);

  it("starts clean: pump A has no finding and the whole bay has no error", () => {
    expect(statuses(bay.a)).toEqual({ Access: "clear", Replacement: "clear", "Power: breaker": "clear", ...QUIET });
    expect(bay.wholeBay.length).toBeGreaterThan(0);
    expect(bay.wholeBay.filter((line) => line.startsWith("error"))).toEqual([]);
  });

  it("finds what pump B breaks: the seal access, the way out and the breaker", () => {
    expect(statuses(bay.b)).toEqual({ Access: "finding", Replacement: "finding", "Power: breaker": "finding", ...QUIET });
    // By hand: 83 mm short, less the 1/2 in. the report allows, is 2.77 in. The report rounds to quarters.
    expect(bay.b.Access?.says).toContain("North wall is 0'-2 3/4\" into HWP-1's seal access");
    expect(bay.b.Access?.says).toContain("door approach");
    expect(bay.b.Replacement?.says).toBe("Blocked by South wall.");
    expect(bay.b["Power: breaker"]?.says).toContain("94 A, more than its 35 A breaker");
    expect([bay.a, bay.b].map((x) => x["Power: motor circuit"]?.numbers?.hp)).toEqual([5, 25]);
  });

  it("gives the same answers in a model with more errors than the clash report lists at once", async () => {
    let unrelated = 0;
    const busy: typeof serviceBaySwap = {
      ...serviceBaySwap,
      runWith(ctx, values) {
        const level = building.level(ctx, { name: "Somewhere else", elevation: units.ft(0) });
        for (let i = 0; i < 24; i++) {
          for (const mark of ["X", "Y"]) equipment.place(ctx, { level, type: "builtin:panelboard-225-mcb@3", at: { x: units.m(3 * i), y: units.m(0) }, mark: `${mark}${i}` });
        }
        unrelated = checks.clashReport(ctx, { detail: "summary", minSeverity: "error" }).total;
        return serviceBaySwap.runWith(ctx, values);
      },
    };
    const there = await run("B", busy);
    expect(unrelated).toBeGreaterThan(20);
    expect(there.b).toEqual(bay.b);
    expect(there.a).toEqual(bay.a);
    expect(there.wholeBay).toEqual(bay.wholeBay);
  }, 120_000);

  it("doesn't call the access clear when the project turned its rules off", async () => {
    const ruleOff = (...rules: string[]): typeof serviceBaySwap => ({
      ...serviceBaySwap,
      runWith(ctx, values) {
        checks.configureRules(ctx, { rules: Object.fromEntries(rules.map((rule) => [rule, { enabled: false, note: "A made-up reason" }]))});
        return serviceBaySwap.runWith(ctx, values);
      },
    });
    const both = await run("B", ruleOff("clearance-intrusion", "architecture.door_clearance"));
    expect(both.b.Access).toMatchObject({ status: "not known", says: "This project turned off clearance-intrusion and architecture.door_clearance." });
    // One rule still finds the big pump, but can't clear the small one alone.
    const one = await run("B", ruleOff("clearance-intrusion"));
    expect([one.a.Access?.status, one.b.Access?.status]).toEqual(["not known", "finding"]);
    // A rule that has nothing to do with access changes no answer.
    expect((await run("B", ruleOff("duplicate-footprint"))).a).toEqual(bay.a);
  }, 120_000);

  it("moves 700 lb to the footings as the hand check shares it", () => {
    const more = (corner: string) => Number(bay.b.Structure?.numbers?.[`F-${corner} equipment lb`]) - Number(bay.a.Structure?.numbers?.[`F-${corner} equipment lb`]);
    for (const [corner, pounds] of [["A1", 172.2], ["B1", 166.9], ["A2", 183.3], ["B2", 177.6]] as const) {
      expect(Math.abs(more(corner) - pounds)).toBeLessThan(1);
    }
  });

  it("refuses the pump whose connections moved, leaves the pipes alone, and brings every answer back with pump A", () => {
    expect(bay.swap).toEqual({ pipesStayed: true, movedConnections: expect.stringContaining("HWP-1 is 3.937\" away from what it connects to"), notBackAfterPumpA: [] });
  });

  it("says why an answer isn't known, and names the call and its limits for the rest", () => {
    for (const answer of Object.values(bay.b)) {
      expect(answer.says.length).toBeGreaterThan(20);
      if (answer.status !== "not known") expect([answer.call, answer.limits]).toEqual([expect.any(String), expect.any(String)]);
    }
  });

  it("leaves the chosen pump", async () => {
    const last = (out: typeof bay.out) => JSON.stringify(out.batches.flatMap((b) => b.commands).filter((c) => c.type === "set_part_type").at(-1));
    expect(last(bay.out)).toContain("service-bay.pump-b");
    expect(last((await run("A")).out)).toContain("service-bay.pump-a");
  }, 120_000);
});
