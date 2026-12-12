# Ceiling openings escape or nest

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

A cut spans a concave notch although its vertices are inside. Another cut fits inside a larger hole. The writer checks vertices individually.

Source review · packages/bim-kernel/src/ceilings/outline.ts:26–29 and bim-kernel/src/ceilings/commands.ts:195–202

**Design** · Apply the existing areaHolesProblem to the whole cleaned set for authoring and import. Check retained holes after outline edits.

## Repro · geometry-escaped-hole

Seed 6 · 2 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("geometry:escaped-hole:scripts/props/geometry.ts", async () => {
  const r = await session({
  "seed": 6,
  "steps": 200,
  "shape": "hole",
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
                "x": 0,
                "y": 0
              },
              {
                "x": 1,
                "y": 0
              },
              {
                "x": 6000,
                "y": 10000
              },
              {
                "x": 0,
                "y": 5000
              }
            ],
            "holes": [
              [
                {
                  "x": 0,
                  "y": 0
                },
                {
                  "x": 3500,
                  "y": 7015
                },
                {
                  "x": 3000,
                  "y": 7015
                }
              ]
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

## Repro · geometry-nested-holes

Seed 7 · 2 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("geometry:nested-holes:scripts/props/geometry.ts", async () => {
  const r = await session({
  "seed": 7,
  "steps": 200,
  "shape": "nested",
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
                "x": 0,
                "y": 0
              },
              {
                "x": 187,
                "y": 0
              },
              {
                "x": 1500,
                "y": 2000
              },
              {
                "x": 0,
                "y": 4000
              }
            ],
            "holes": [
              [
                {
                  "x": 1,
                  "y": 1
                },
                {
                  "x": 109,
                  "y": 1
                },
                {
                  "x": 1,
                  "y": 3000
                }
              ],
              [
                {
                  "x": 1,
                  "y": 1
                },
                {
                  "x": 1,
                  "y": 262
                },
                {
                  "x": 1035,
                  "y": 2100
                }
              ]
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
