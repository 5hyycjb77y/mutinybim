# Translation changes the area of a square

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

A 1000 mm square near 900000000 mm yields 0.999936 m² at the original offset. World-coordinate cross products lose precision.

Source review · packages/bim-kernel/src/placement/geometric-math.ts:161–192

**Design** · Translate rings to one origin before summing moments, then translate the centroid back. Check both windings and shafts.

## Repro · geometry-area

Seed 8 · 2 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("geometry:area:scripts/props/geometry.ts", async () => {
  const r = await session({
  "seed": 8,
  "steps": 200,
  "shape": "offset",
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
                "x": 900001027,
                "y": 900000027
              },
              {
                "x": 900001027,
                "y": 900001027
              },
              {
                "x": 900000027,
                "y": 900001027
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
