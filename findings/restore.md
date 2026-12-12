# Undo changes the phase of deleted work

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Create a wall, activate Existing, delete and undo. The restored wall picks up the active phase. Random seed 22 also turned a pipe with an implicit default phase into existing work.

Source review · packages/bim-kernel/src/command-core.ts:251–253 and bim-kernel/src/organization/rules.ts:20–33

**Design** · Exclude restored records from new-element stamping. Keep validation and lock checks.

## Repro · undo-undo-content

Seed 10 · 4 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("undo:undo-content:scripts/props/session.ts", async () => {
  const r = await session({
  "seed": 10,
  "steps": 200,
  "shape": "restore",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "undo",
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
            "x": 187,
            "y": 0
          }
        }
      },
      "require": true
    },
    {
      "cmd": {
        "type": "set_active_phase",
        "phaseId": "phase-existing"
      },
      "require": true
    },
    {
      "cmd": {
        "type": "delete_elements",
        "ids": [
          "w"
        ],
        "policy": "disconnect"
      },
      "require": true
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```

## Repro · 22-0

Seed 22 · 4 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("undo:undo-content:scripts/props/session.ts", async () => {
  const r = await session({
  "seed": 22,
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
        "type": "route_run",
        "idPrefix": "pipe",
        "levelId": "L",
        "domain": "pipe",
        "points": [
          {
            "x": 0,
            "y": 1200
          },
          {
            "x": 156,
            "y": 1200
          }
        ],
        "elevationMm": 0,
        "system": {
          "id": "x",
          "kind": "domestic_cold_water"
        },
        "size": {
          "shape": "pipe",
          "nominalMm": 1,
          "material": "copper"
        }
      }
    },
    {
      "cmd": {
        "type": "set_active_phase",
        "phaseId": "phase-existing"
      }
    },
    {
      "cmd": {
        "type": "delete_elements",
        "ids": [
          "pipe-s1"
        ],
        "policy": "disconnect"
      }
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
