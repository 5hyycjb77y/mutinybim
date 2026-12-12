# Cutting a void misses a penetration delta

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Route a pipe through a wall, then cut an unfilled opening. The full check identifies a penetration. The incremental block misses it. A void has no independent collision body to schedule nearby speakers.

Source review · packages/bim-lint/src/block.ts:96–128 and bim-lint/src/engine.ts:212–236

**Design** · Schedule both host-wall bounds on opening edits and verify the reverse deletion and filled door controls.

## Repro · lint-new-penetration

Seed 13 · 4 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("lint:new-penetration:scripts/props/lint.ts", async () => {
  const r = await session({
  "seed": 13,
  "steps": 200,
  "shape": "void",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "lint",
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
        "type": "create_element",
        "kind": "wall",
        "levelId": "L",
        "elementId": "w",
        "placement": {
          "kind": "line",
          "start": {
            "x": 0,
            "y": 0
          },
          "end": {
            "x": 3000,
            "y": 0
          }
        }
      },
      "require": true
    },
    {
      "cmd": {
        "type": "route_run",
        "idPrefix": "x",
        "levelId": "L",
        "domain": "pipe",
        "points": [
          {
            "x": 1557,
            "y": -114
          },
          {
            "x": 1557,
            "y": 114
          }
        ],
        "elevationMm": 914,
        "system": {
          "id": "x",
          "kind": "domestic_cold_water"
        },
        "size": {
          "shape": "pipe",
          "nominalMm": 1,
          "material": "copper"
        }
      },
      "require": true
    },
    {
      "cmd": {
        "type": "create_hosted",
        "elementId": "cut",
        "kind": "opening",
        "openingType": "x",
        "hostId": "w",
        "s": 1557,
        "side": 1,
        "size": {
          "widthMm": 1
        }
      },
      "require": true
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
