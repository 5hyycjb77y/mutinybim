/** @jest-environment node */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { checkWitness, type PaveMoveAnswer } from "@permitzip/bim-moves";
import { checks, defineScript, runScript, sliceModel } from "../src";
import { armSpec, benchModel } from "../../bim-moves/__tests__/fixtures/bench-arm";

installFirstPartyAddOns();
// The bench arm (bim-lint fixtures/bench-arm.ts): its whole shoulder × elbow box as one checks.move answer.
const script = defineScript({ kind: "layout", parameters: {}, reads: { all: true }, run(ctx) {
  const a = checks.move(ctx, armSpec({ minWidth: 1 / 32 }));
  ctx.report("pave", { state: a.state, everyPoseClear: a.everyPoseClear, count: a.count, verdict: a.proof.verdict, check: checkWitness(a.proof.witness).status });
} });
const run = (post: { x: number; y: number }) => runScript(script, { slice: sliceModel(benchModel(post), { all: true }, [], [], {}, { moveLinkInventoryComplete: true }), values: {}, scriptHash: "sha256:pave" });

it("checks.move kind pave runs through the typed kit: every pose clear with the post away, Blocked with it in reach", async () => {
  const away = (await run({ x: 2500, y: 2500 })).report?.[0]?.value as unknown as Pick<PaveMoveAnswer, "state" | "everyPoseClear"> & { verdict: string; check: string };
  expect(away).toMatchObject({ state: "clear", everyPoseClear: true, verdict: "clear", check: "ok" });
  const near = (await run({ x: 300, y: 1250 })).report?.[0]?.value as unknown as Pick<PaveMoveAnswer, "state" | "count"> & { verdict: string; check: string };
  expect(near).toMatchObject({ state: "blocked", verdict: "blocked", check: "ok" });
  expect(near.count.blocked).toBeGreaterThan(0);
});
