# Choosing the branch sill keeps the other value

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Change a 900 mm sill to 1000 on Main and 1500 on the branch. Choose theirs. The conflict clears but 1000 stays. The resolver splits the literal key opening.sill_mm into path segments.

Source review · packages/bim-kernel/src/branches/merge.ts:134–156,162–182,458–464

**Design** · Retain actual key segments during the recursive merge. Review ambiguous paths before changing resolution semantics.

## Repro · merge-sill-choice

Seed 4 · 1 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("merge:sill-choice:scripts/props/merge.ts", async () => {
  const r = await session({
  "seed": 4,
  "steps": 200,
  "shape": "sill",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "merge",
  "trace": [
    {
      "merge": "sill",
      "n": 0
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
