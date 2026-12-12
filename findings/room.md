# A bounded room touches itself

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Seed 70 reduces to a level, two intersecting wall chains and one room placement. Nonadjacent edges touch. Exact source of the degenerate segment remains unconfirmed.

Source review · packages/bim-kernel/src/spaces/boundaries/face-walk.ts:222–245 and bim-kernel/src/spaces/space-geometry.ts:80–114

**Design** · Trace the face through arrangement and cleanup. Reject non-simple output or split it while preserving area.

## Repro · 70-0

Seed 70 · 4 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("geometry:self-contact:scripts/props/geometry.ts", async () => {
  const r = await session({
  "seed": 70,
  "steps": 200,
  "every": 1,
  "only": "geometry",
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
        "type": "create_elements",
        "idPrefix": "x",
        "levelId": "L",
        "kind": "wall",
        "points": [
          {
            "x": 1525,
            "y": 0
          },
          {
            "x": 6100,
            "y": 1000
          },
          {
            "x": 0,
            "y": 0
          }
        ],
        "closed": true
      }
    },
    {
      "cmd": {
        "type": "create_elements",
        "idPrefix": "g10",
        "levelId": "L",
        "kind": "wall",
        "points": [
          {
            "x": 0,
            "y": 187
          },
          {
            "x": 0,
            "y": 0
          }
        ]
      }
    },
    {
      "cmd": {
        "type": "place_space_in_walls",
        "spaceId": "x",
        "levelId": "L",
        "seed": {
          "x": 6000,
          "y": 1000
        }
      }
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
