# A part parameter overwrites the type ID

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Set a valid instance parameter called type_id. The script kit reports the part type T while the MCP row reports the user value. The parameter loop writes into the native facts object.

Source review · packages/bim-sync/src/agent-reads.ts:154–181

**Design** · Agree how colliding facts should be exposed before changing the shared read format.

## Repro · reads-read-type

Seed 15 · 2 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("reads:read-type:scripts/props/reads.ts", async () => {
  const r = await session({
  "seed": 15,
  "steps": 200,
  "shape": "facts",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "reads",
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
        "partId": "p",
        "typeId": "T",
        "partType": {
          "familyName": "x",
          "typeName": "x",
          "category": "generic",
          "typeParams": [],
          "typeValues": {},
          "instanceParams": [
            {
              "name": "type_id",
              "kind": "text",
              "label": "x"
            }
          ],
          "geometry": [
            {
              "kind": "box",
              "center": [
                0,
                0,
                0
              ],
              "size": [
                0,
                0,
                0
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
                0,
                0
              ]
            }
          ],
          "tagFields": [],
          "connectors": [],
          "source": {
            "kind": "builtin",
            "libraryVersion": "x"
          }
        },
        "levelId": "L",
        "position": {
          "x": 0,
          "y": 0
        },
        "values": {
          "type_id": "x"
        }
      },
      "require": true
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
