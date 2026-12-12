# Adding the first slab misses distant equipment

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Place a unit near x=20 m, then add a slab ending at x=6 m. Full checks add outside-building and floating-equipment. The placement rule reads surfaces up to 60.96 m away.

Source review · packages/bim-lint/src/rules/packs/placement.ts:108–112,167–180,208–229

**Design** · Use the spatial index for placement readers in the changed surface band. Measure broad edits on large models.

## Repro · lint-new-outside-building

Seed 14 · 3 steps · argument reduction capped at 1500 trials

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("lint:new-outside-building:scripts/props/lint.ts", async () => {
  const r = await session({
  "seed": 14,
  "steps": 200,
  "shape": "remote",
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
        "type": "place_part",
        "partId": "x",
        "typeId": "builtin:rtu-5-ton@1",
        "partType": {
          "familyName": "x",
          "typeName": "x",
          "category": "mechanical_equipment",
          "typeParams": [
            {
              "name": "length",
              "label": "x",
              "kind": "length"
            },
            {
              "name": "width",
              "label": "x",
              "kind": "length"
            },
            {
              "name": "height",
              "label": "x",
              "kind": "length"
            },
            {
              "name": "cooling_tons",
              "label": "x",
              "kind": "number"
            },
            {
              "name": "supply_cfm",
              "label": "x",
              "kind": "number"
            },
            {
              "name": "heating_btuh",
              "label": "x",
              "kind": "number"
            },
            {
              "name": "voltage",
              "label": "x",
              "kind": "number"
            },
            {
              "name": "mca",
              "label": "x",
              "kind": "number"
            },
            {
              "name": "mocp",
              "label": "x",
              "kind": "number"
            },
            {
              "name": "weight",
              "label": "x",
              "kind": "number",
              "min": 0
            }
          ],
          "typeValues": {
            "length": 2300,
            "width": 1400,
            "height": 1100,
            "cooling_tons": 5,
            "supply_cfm": 2000,
            "heating_btuh": 115000,
            "voltage": 460,
            "mca": 14,
            "mocp": 20,
            "weight": 950
          },
          "instanceParams": [
            {
              "name": "serves",
              "label": "Serves",
              "kind": "text"
            },
            {
              "name": "curb",
              "label": "Roof curb",
              "kind": "text"
            }
          ],
          "connectors": [
            {
              "id": "supply",
              "label": "Supply",
              "domain": "duct",
              "systemKind": "supply_air",
              "position": [
                -400,
                0,
                0
              ],
              "direction": [
                0,
                0,
                -1
              ],
              "shape": "rect",
              "width": 609.5999999999999,
              "height": 304.79999999999995,
              "endType": "mechanical.flanged",
              "flow": {
                "param": "supply_cfm"
              },
              "flowDirection": "out",
              "role": "source"
            },
            {
              "id": "return",
              "label": "Return",
              "domain": "duct",
              "systemKind": "return_air",
              "position": [
                400,
                0,
                0
              ],
              "direction": [
                0,
                0,
                -1
              ],
              "shape": "rect",
              "width": 609.5999999999999,
              "height": 355.59999999999997,
              "endType": "mechanical.flanged",
              "flow": {
                "param": "supply_cfm"
              },
              "flowDirection": "in",
              "role": "source"
            },
            {
              "id": "power",
              "label": "Power",
              "domain": "electrical",
              "systemKind": "power",
              "position": [
                0,
                0,
                {
                  "param": "height"
                }
              ],
              "direction": [
                0,
                0,
                1
              ],
              "shape": "none",
              "voltage": {
                "param": "voltage"
              },
              "poles": 3,
              "flow": 11000
            }
          ],
          "geometry": [
            {
              "kind": "box",
              "center": [
                0,
                0,
                {
                  "param": "height",
                  "scale": 0.5
                }
              ],
              "size": [
                {
                  "param": "length"
                },
                {
                  "param": "width"
                },
                {
                  "param": "height"
                }
              ]
            }
          ],
          "symbol": [
            {
              "kind": "rect",
              "center": [
                0,
                0
              ],
              "size": [
                {
                  "param": "length"
                },
                {
                  "param": "width"
                }
              ]
            },
            {
              "kind": "line",
              "from": [
                {
                  "param": "length",
                  "scale": -0.5
                },
                {
                  "param": "width",
                  "scale": -0.5
                }
              ],
              "to": [
                {
                  "param": "length",
                  "scale": 0.5
                },
                {
                  "param": "width",
                  "scale": 0.5
                }
              ]
            },
            {
              "kind": "line",
              "from": [
                {
                  "param": "length",
                  "scale": -0.5
                },
                {
                  "param": "width",
                  "scale": 0.5
                }
              ],
              "to": [
                {
                  "param": "length",
                  "scale": 0.5
                },
                {
                  "param": "width",
                  "scale": -0.5
                }
              ]
            }
          ],
          "tagFields": [
            "mark"
          ],
          "source": {
            "kind": "builtin",
            "libraryVersion": "2026.10.1"
          }
        },
        "levelId": "L",
        "position": {
          "x": 20034,
          "y": 0
        },
        "mark": "remote"
      },
      "require": true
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
              "x": 6000,
              "y": 0
            },
            {
              "x": 6000,
              "y": 4000
            },
            {
              "x": 0,
              "y": 4000
            }
          ]
        }
      },
      "require": true
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
