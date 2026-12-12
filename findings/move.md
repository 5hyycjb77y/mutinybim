# Undo of a move adds a wall host

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Seed 41 reduced to a level, walls, a part and a move. The original part had no host at y=0. After undo it had a wall_face host at y=100 mm. Snapping is a candidate cause. The triggering hook still needs tracing.

Source review · packages/bim-kernel/src/part-commands.ts:1284–1322 and bim-kernel/src/spatial.ts:483–505

**Design** · Compare the stored before record with each edit hook and derivation pass. Restore the prior host exactly.

## Repro · 41-0

Seed 41 · 4 steps · argument reduction capped at 1500 trials

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("undo:undo-content:scripts/props/session.ts", async () => {
  const r = await session({
  "seed": 41,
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
        "type": "create_elements",
        "idPrefix": "x",
        "levelId": "L",
        "kind": "wall",
        "points": [
          {
            "x": 0,
            "y": 0
          },
          {
            "x": 0,
            "y": 125
          }
        ]
      }
    },
    {
      "cmd": {
        "type": "place_part",
        "partId": "p",
        "typeId": "T",
        "partType": {
          "typeName": "x",
          "category": "generic",
          "typeParams": [],
          "typeValues": {},
          "instanceParams": [
            {
              "name": "q",
              "label": "x",
              "kind": "number"
            }
          ],
          "connectors": [],
          "geometry": [],
          "symbol": [],
          "tagFields": [],
          "source": {
            "kind": "builtin",
            "libraryVersion": "x"
          },
          "model": {
            "schema": 3,
            "id": "x",
            "referencePlanes": [],
            "sketches": [
              {
                "id": "foot",
                "name": "x",
                "plane": "base",
                "points": [
                  {
                    "id": "foot_a",
                    "u": 0,
                    "v": 0
                  },
                  {
                    "id": "foot_b",
                    "u": 100,
                    "v": 0
                  },
                  {
                    "id": "foot_c",
                    "u": 100,
                    "v": 0
                  },
                  {
                    "id": "foot_d",
                    "u": 0,
                    "v": 0
                  }
                ],
                "entities": [
                  {
                    "kind": "rectangle",
                    "id": "foot_rect",
                    "corners": [
                      "foot_a",
                      "foot_b",
                      "foot_c",
                      "foot_d"
                    ]
                  }
                ],
                "constraints": [
                  {
                    "kind": "fix",
                    "point": "foot_c",
                    "v": 40
                  }
                ]
              }
            ],
            "profiles": [
              {
                "id": "outline",
                "name": "x",
                "sketch": "foot",
                "outer": {
                  "edges": [
                    "foot_rect"
                  ]
                }
              }
            ],
            "features": [
              {
                "kind": "extrude",
                "id": "solid",
                "name": "x",
                "operation": "join",
                "profile": "outline",
                "start": 0,
                "end": 100
              }
            ],
            "bodies": [
              {
                "id": "block",
                "name": "Block",
                "features": [
                  "solid"
                ]
              }
            ],
            "joints": [
              {
                "kind": "prismatic",
                "id": "slide",
                "name": "Slide",
                "parent": "ground",
                "child": "block",
                "axis": {
                  "at": {
                    "x": 0,
                    "y": 0,
                    "z": 0
                  },
                  "along": "y"
                },
                "value": {
                  "param": "q",
                  "scale": 4000
                },
                "limits": {
                  "min": 0,
                  "max": 4000
                }
              }
            ],
            "closures": [],
            "symbols": [],
            "types": [],
            "planDisplay": "model"
          },
          "familyName": "Slider"
        },
        "levelId": "L",
        "position": {
          "x": 0,
          "y": 0
        },
        "mark": "p"
      }
    },
    {
      "cmd": {
        "type": "move_elements",
        "ids": [
          "p"
        ],
        "delta": {
          "x": 0,
          "y": -900
        }
      }
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
