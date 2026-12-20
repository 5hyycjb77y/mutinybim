/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { cabinPoses, check, count, drop, height, radius, step, wheel } from "../src/examples/holiday-wheel";
import { checkTierWitness } from "../src/geometry/tier-pave-witness";

describe("Holiday wheel, synthetic cabin boxes and one market crate", () => {
  test("each suspension point turns about the axle while its cabin stays plumb", () => {
    for (const angle of [0, 7.25, 30, 90, 180, 270, 359.5, 360]) {
      const cabins = cabinPoses(angle);
      expect(cabins).toHaveLength(count);
      cabins.forEach(({ centerM: [x, up, z] }, i) => {
        const t = (angle + i * step) * Math.PI / 180;
        expect(x).toBeCloseTo(radius * Math.sin(t), 8);
        expect(up).toBeCloseTo(height - drop - radius * Math.cos(t), 8);
        expect(z).toBeCloseTo(0, 8);
      });
    }
    expect(() => cabinPoses(361)).toThrow();
    expect(cabinPoses(0).map(c => c.id)).toEqual(cabinPoses(180).map(c => c.id));
  });

  test("a crate misses both stops but blocks the turn between them", () => {
    for (const angle of [0, step]) expect(check(wheel(0, [angle, angle])).verdict).toBe("clear");
    const f = wheel(0, [0, step]);
    const answer = check(f);
    expect(answer.verdict).toBe("blocked");
    expect(answer.contact).toMatchObject({ body: "Cabin 01", obstacle: "Market crate" });
    const [lo, hi] = answer.contact!.at[0]!;
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeLessThan(step);
    expect(check(wheel(0)).verdict).toBe("blocked");
    expect(check(wheel(1.2)).verdict).toBe("not_proven");
    expect(check({ ...f, maxDepth: 0 }).verdict).toBe("not_proven");
  });

  test("a fresh complete turn clears the relocated crate and rejects stale or changed evidence", () => {
    const f = wheel(4);
    const answer = check(f);
    expect(answer.verdict).toBe("clear");
    const saved = JSON.parse(JSON.stringify(answer.witness));
    expect(checkTierWitness(saved, f).status).toBe("ok");
    expect(checkTierWitness(saved, wheel(0)).status).toBe("rejected");
    saved.obstacles.summary.verdict = "blocked";
    expect(checkTierWitness(saved, f).status).toBe("rejected");
  });
});
