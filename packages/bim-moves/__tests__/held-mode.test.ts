// SPDX-License-Identifier: Apache-2.0
import { proveHeldMode, sealHeldMode, type HeldModeInput } from "../src/geometry/held-mode";
import { checkHeldMode } from "../src/geometry/held-mode-witness";

const input: HeldModeInput = {
  trip: [4, 5], reset: [1, 2], stops: [0, 8], start: 0,
  steps: [{ to: 6, expect: "latched" }, { to: 3, expect: "latched" }, { to: 1, expect: "released" }],
};

describe("synthetic held mode", () => {
  it("benchmarks the exact threshold crossings over all admissible guard values", () => {
    // Ideal hysteresis analogue: https://www.mathworks.com/help/simulink/slref/relay.html
    // On 0→6, x(t)=6t, so trip is t∈[4/6,5/6]. On 3→1, x(t)=3−2t, so release is
    // t∈[1/2,1]. Receipt keeps driver ranges rather than rounding these time fractions.
    const w = proveHeldMode(input);
    expect(w.obstacles.observations.map(o => [o.end, o.crossing]))
      .toEqual([["latched", [4, 5]], ["latched", null], ["released", [1, 2]]]);
    expect(w.travel.verified).toEqual([0, 3]);
    expect(checkHeldMode(JSON.parse(JSON.stringify(w)))).toEqual({ ok: true, status: "met" });
  });

  it("seals a snapshot rather than retaining caller-owned arrays or steps", () => {
    const source = JSON.parse(JSON.stringify(input));
    const w = proveHeldMode(source);
    const before = JSON.stringify(w);
    source.trip[0] = 0; source.reset.reverse(); source.steps[0].to = 99;
    expect(JSON.stringify(w)).toBe(before);
    expect(checkHeldMode(w)).toEqual({ ok: true, status: "met" });
  });

  it("refuses malformed input and reads finite but overlapping thresholds as Not proven", () => {
    expect(() => proveHeldMode({ ...input, start: Infinity })).toThrow(TypeError);
    const w = proveHeldMode({ ...input, reset: [3, 4] });
    expect(w.obstacles.reason).toBe("invalid-declaration");
    expect(checkHeldMode(w)).toEqual({ ok: true, status: "not_proven" });
  });

  it.each([3, 4, 4.5, 5, 6, 9])("handles endpoint %s conservatively", to => {
    const w = proveHeldMode({ ...input, steps: [{ to, expect: "latched" }] });
    const expected = to === 3 || to === 9 ? "short" : to < 5 ? "not_proven" : "met";
    expect(w.obstacles.status).toBe(expected);
    expect(checkHeldMode(w)).toEqual({ ok: true, status: expected });
    if (expected !== "met") expect(w.travel.verified).toBeNull();
  });

  it("keeps a met prefix but will not certify from the uncertain release", () => {
    const w = proveHeldMode({ ...input, steps: [input.steps[0]!, { to: 2, expect: "released" }, { to: 0, expect: "released" }] });
    expect(w.travel.verified).toEqual([0, 1]);
    expect(w.obstacles.reason).toBe("release-guard-ambiguous");
    expect(checkHeldMode(w)).toEqual({ ok: true, status: "not_proven" });
  });

  it("fails closed after the released terminal state", () => {
    const w = proveHeldMode({ ...input, steps: [...input.steps, { to: 7, expect: "latched" }] });
    expect(w.travel.verified).toEqual([0, 3]);
    expect(w.obstacles.reason).toBe("beyond-single-cycle");
    expect(checkHeldMode(w)).toEqual({ ok: true, status: "not_proven" });
  });

  it.each([
    ["travel", "requested", [0, 2]], ["travel", "verified", [0, 1]], ["travel", "verified", null],
    ["obstacles", "status", "short"], ["obstacles", "status", "not_proven"],
    ["obstacles", "reason", "release-guard-ambiguous"], ["obstacles", "failure", { at: 8 }],
    ["first", "step", 2], ["first", "from", 0.5], ["first", "to", 5],
    ["first", "prior", "released"], ["first", "end", "free"], ["first", "expect", "free"],
    ["first", "crossing", [4.5, 5]], ["first", "crossing", null],
    ["last", "crossing", [1, 1.5]], ["last", "prior", "free"],
  ] as const)("refuses re-sealed false %s.%s = %j", (target, key, value) => {
    const copy = JSON.parse(JSON.stringify(proveHeldMode(input)));
    const record = target === "first" ? copy.obstacles.observations[0] :
      target === "last" ? copy.obstacles.observations[2] : copy[target];
    record[key] = value;
    expect(checkHeldMode(sealHeldMode(copy))).toEqual({ ok: false, reason: "mode-claim" });
  });

  it("rejects a forged release at the reset high edge with otherwise valid formatting", () => {
    const w = proveHeldMode(input);
    const copy = JSON.parse(JSON.stringify(w));
    copy.travel.input.steps[2].to = 2;
    copy.obstacles.observations[2].to = 2;
    expect(checkHeldMode(sealHeldMode(copy))).toEqual({ ok: false, reason: "mode-claim" });
  });
});
