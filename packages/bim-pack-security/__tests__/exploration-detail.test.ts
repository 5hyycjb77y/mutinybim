/** @jest-environment node */
import { PackSet, PACK_READ_POINT } from "@permitzip/bim-pack";
import { abstractCounter, abstractAllocation, abstractRestoration, exploreStates, exploreStateCoverage, shortestCounterWitness, SECURITY_PACK } from "@permitzip/bim-pack-security";
import { specimen } from "./fixtures/studio";
test("accounts for incomplete frontier, partial source and attempted transitions without publishing paths", () => {
  const checked = exploreStateCoverage(abstractCounter, 2);
  expect(checked).toMatchObject({
    complete: false,
    states: 2,
    labelledEdges: 4,
    reason: "state_limit",
    coverage: {
      limit: 2,
      fullyExpanded: 1,
      remainingSources: 1,
      attemptedTransitions: 5,
      alphabetSize: 3,
      enabledLabelsSeen: 3
    }
  });
  expect(exploreStateCoverage({
    ...abstractCounter,
    events: [...abstractCounter.events].reverse()
  }, 2)).toEqual(checked);
  expect(exploreStateCoverage(abstractCounter, 3)).toMatchObject({
    complete: true,
    coverage: {
      fullyExpanded: 3,
      remainingSources: 0,
      attemptedTransitions: 9
    }
  });
  const set = PackSet.create([SECURITY_PACK]);
  const read = set.items(PACK_READ_POINT).find(r => r.id === "security.abstract_egress")!;
  expect(read.run(specimen(), {
    stateLimit: 1
  })).toMatchObject({
    complete: false,
    review: "licensed_review_required"
  });
  expect(read.run(specimen(), {
    stateLimit: 50001
  })).toEqual({
    refused: expect.any(String)
  });
  expect(JSON.stringify(read.run(specimen(), {}))).not.toMatch(/witness|trace|path|sequence/i);
});
test("shortest witnesses exist only on the bounded integer addition example", () => {
  expect(shortestCounterWitness({
    target: 6,
    maximum: 8,
    increments: [3, 1, 2]
  })).toEqual({
    status: "found",
    values: [0, 3, 6]
  });
  expect(shortestCounterWitness({
    target: 0,
    maximum: 8,
    increments: [2]
  })).toEqual({
    status: "found",
    values: [0]
  });
  expect(shortestCounterWitness({
    target: 5,
    maximum: 8,
    increments: [2]
  })).toEqual({
    status: "unreachable"
  });
  expect(shortestCounterWitness({
    target: 5,
    maximum: 8,
    increments: [1],
    stateLimit: 2
  })).toEqual({
    status: "unknown",
    reason: "state_limit"
  });
  expect(() => shortestCounterWitness({
    target: 1,
    maximum: 8,
    increments: [0]
  })).toThrow();
});
test("restoration preserves free egress and rest in the abstract fault mode", () => {
  expect(exploreStates(abstractRestoration).properties).toContainEqual({id:"restored_egress",status:"pass",violations:0});
  const changed = {...abstractRestoration, step: (s: Parameters<typeof abstractRestoration.step>[0], event: string) =>
    event === "recover" ? undefined : abstractRestoration.step(s,event)};
  expect(exploreStates(changed).properties).toContainEqual({id:"restored_egress",status:"fail",violations:1});
});
test("the allocation fixture exercises both holders and independently checks grant and mutual exclusion", () => {
  const result = exploreStates(abstractAllocation);
  expect(result).toMatchObject({
    complete: true,
    states: 5,
    labelledEdges: 13,
    properties: [{
      id: "mutual_exclusion",
      status: "pass"
    }, {
      id: "authorized_state",
      status: "pass"
    }]
  });
});
