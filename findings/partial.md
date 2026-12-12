# Partial landing hides a deletion and conflicts with a re-edit

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Known #963. Land architecture with mechanical waiting. Re-edit the 200 mm wall on the branch alone and preview reports a conflict. Delete a newly landed wall and preview omits the deletion. Both comparisons still start at the original fork. Identical edits on both sides passed.

Source review · packages/bim-sync/src/merge/engine.ts:164–183 and bim-kernel/src/branches/merge.ts:306–330

**Design** · Track a per-record common ancestor across partial landings and rebase. Preserve independent changes on Main.

## Repro · merge-partial-edit

Seed 1 · 1 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("merge:partial-edit:scripts/props/merge.ts", async () => {
  const r = await session({
  "seed": 1,
  "steps": 200,
  "shape": "edit",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "merge",
  "trace": [
    {
      "merge": "edit",
      "n": 0
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```

## Repro · merge-partial-delete

Seed 2 · 1 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("merge:partial-delete:scripts/props/merge.ts", async () => {
  const r = await session({
  "seed": 2,
  "steps": 200,
  "shape": "delete",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "merge",
  "trace": [
    {
      "merge": "delete",
      "n": 0
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
