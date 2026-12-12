# Independent wall-end values conflict

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Set join.disallow_start and join.disallow_end independently on a wall with no values map. The parent values conflicts because the base is missing.

Source review · packages/bim-kernel/src/branches/merge.ts:109–156

**Design** · Treat an absent optional values map as empty for disjoint leaf additions only. Keep true same-key conflicts.

## Repro · merge-independent-keys

Seed 3 · 1 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("merge:independent-keys:scripts/props/merge.ts", async () => {
  const r = await session({
  "seed": 3,
  "steps": 200,
  "shape": "disjoint",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "merge",
  "trace": [
    {
      "merge": "disjoint",
      "n": 0
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
