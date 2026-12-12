# A ceiling accepts the slit walk

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

The D-18a walk has a backtracking closing edge. The strict crossing predicate lets it through. This is a ceiling input reproduction.

Source review · packages/bim-kernel/src/spaces/space-geometry.ts:48–64,80–114

**Design** · Add a writer-level simple-ring check. Keep the existing proper-crossing predicate contract. Replay the exact unshifted coordinates with --case slit --seeds 0.

## Repro · geometry-backtrack

Seed 5 · 2 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("geometry:backtrack:scripts/props/geometry.ts", async () => {
  const r = await session({
  "seed": 5,
  "steps": 200,
  "shape": "slit",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "geometry",
  "trace": [
    {
      "cmd": {
        "type": "create_level",
        "levelId": "L",
        "name": "x",
        "elevationMm": 0
      },
      "require": true
    },
    {
      "cmd": {
        "type": "create_ceiling",
        "ceilings": [
          {
            "levelId": "L",
            "ceilingId": "c",
            "heightMm": 1,
            "outline": [
              {
                "x": 1,
                "y": 10999
              },
              {
                "x": 0,
                "y": 0
              },
              {
                "x": 21,
                "y": 10999
              },
              {
                "x": 0,
                "y": 10999
              }
            ]
          }
        ]
      },
      "require": true
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
