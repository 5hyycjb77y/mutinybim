# Ceiling-only edits miss new and resolved duct warnings

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Lower the ceiling to the top of the duct and raise it back. Full checks change. Incremental checks miss both directions. The rule runs on segments and does not subscribe to ceiling changes.

Source review · packages/bim-pack-mechanical/src/lint/route-crossings.ts:59–82 and bim-lint/src/engine.ts:279–337

**Design** · Schedule affected segments using both outlines and a vertical reach independent of the ordinary near radius.

## Repro · 27-0

Seed 27 · 4 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("lint:new-duct-ceiling-clearance:scripts/props/lint.ts", async () => {
  const r = await session({
  "seed": 27,
  "steps": 200,
  "every": 1,
  "only": "lint",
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
        "type": "create_ceiling",
        "ceilings": [
          {
            "levelId": "L",
            "ceilingId": "c",
            "heightMm": 1,
            "outline": [
              {
                "x": 0,
                "y": 0
              },
              {
                "x": 46,
                "y": 0
              },
              {
                "x": 0,
                "y": 4000
              }
            ]
          }
        ]
      }
    },
    {
      "cmd": {
        "type": "route_run",
        "idPrefix": "x",
        "levelId": "L",
        "domain": "duct",
        "points": [
          {
            "x": 0,
            "y": 0
          },
          {
            "x": 0,
            "y": 250
          }
        ],
        "elevationMm": 2200,
        "system": {
          "id": "x",
          "kind": "supply_air"
        },
        "size": {
          "shape": "rect",
          "width": 1,
          "height": 100
        }
      }
    },
    {
      "cmd": {
        "type": "edit_ceiling",
        "ceilingId": "c",
        "heightMm": 2300
      }
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```

## Repro · 65-0

Seed 65 · 5 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("lint:resolved-duct-ceiling-clearance:scripts/props/lint.ts", async () => {
  const r = await session({
  "seed": 65,
  "steps": 200,
  "every": 1,
  "only": "lint",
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
        "type": "create_ceiling",
        "ceilings": [
          {
            "levelId": "L",
            "ceilingId": "c",
            "heightMm": 1,
            "outline": [
              {
                "x": 0,
                "y": 0
              },
              {
                "x": 46,
                "y": 0
              },
              {
                "x": 0,
                "y": 4000
              }
            ]
          }
        ]
      }
    },
    {
      "cmd": {
        "type": "edit_ceiling",
        "ceilingId": "c",
        "heightMm": 2300
      }
    },
    {
      "cmd": {
        "type": "route_run",
        "idPrefix": "x",
        "levelId": "L",
        "domain": "duct",
        "points": [
          {
            "x": 0,
            "y": 0
          },
          {
            "x": 0,
            "y": 156
          }
        ],
        "elevationMm": 2200,
        "system": {
          "id": "x",
          "kind": "supply_air"
        },
        "size": {
          "shape": "rect",
          "width": 1,
          "height": 100
        }
      }
    },
    {
      "cmd": {
        "type": "edit_ceiling",
        "ceilingId": "c",
        "heightMm": 1
      }
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
