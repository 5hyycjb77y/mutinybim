# An explicit lock blocks undo

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Test-only · Needs a human

The inverse of lock_elements is refused while locked. This is a deliberate constraint. Treating every successful edit as freely invertible overstates the guarantee.

Source review · packages/bim-kernel/src/elements/lock.ts:7–36

**Design** · Specify a separate lock lifecycle property. Keep the refusal and do not disable locks.

## Repro · 17-0

Seed 17 · 3 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("undo:inverse-refused:scripts/props/session.ts", async () => {
  const r = await session({
  "seed": 17,
  "steps": 200,
  "every": 1,
  "only": "undo",
  "trace": [
    {
      "cmd": {
        "type": "create_level",
        "levelId": "L",
        "name": "x",
        "elevationMm": 0
      }
    },
    {
      "cmd": {
        "type": "create_element",
        "elementId": "floor",
        "kind": "slab",
        "levelId": "L",
        "placement": {
          "kind": "area",
          "outline": [
            {
              "x": 0,
              "y": 0
            },
            {
              "x": 1,
              "y": 0
            },
            {
              "x": 0,
              "y": 1
            }
          ]
        }
      }
    },
    {
      "cmd": {
        "type": "lock_elements",
        "elementIds": [
          "floor"
        ],
        "state": "existing",
        "reason": "x"
      }
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
