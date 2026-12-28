/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { checkDeclaredTierWitness, paveTier, tierPoseAt } from "../src";
import { towerCrane } from "../src/geometry/tier-pave-templates";

it("exposes the explicit frame-tree solver, bound receipt checker and preview through the optional Moves package", () => {
  const f = towerCrane();
  const answer = paveTier(f);
  expect(answer.verdict).toBe("clear");
  expect(checkDeclaredTierWitness(JSON.parse(JSON.stringify(answer.witness)), f)).toEqual({
    status: "ok", summary: answer.witness.obstacles.summary,
  });
  expect(checkDeclaredTierWitness(answer.witness, towerCrane({ roof: 6.4 }))).toMatchObject({ status: "rejected", reason: "stale" });
  expect(checkDeclaredTierWitness(answer.witness, undefined as never)).toMatchObject({ status: "rejected", reason: "receiving fixture required" });
  expect(tierPoseAt(f, [0, 720, 4])).not.toBeNull();
});
