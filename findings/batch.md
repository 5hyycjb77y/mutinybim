# A batch blocks its own undo

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Needs a human

Create a phase and assign an existing wall to it in one batch. Both inverse and unwind refuse. The user scan still sees the assignment that undo would remove.

Source review · packages/bim-kernel/src/part-commands.ts:1310 and bim-kernel/src/organization/commands.ts:1270–1280

**Design** · Classify deleted organization rows on the old head and check references on the restored draft. Test a later independent assignment as a refusal.

## Repro · undo-inverse-refused

Seed 9 · 3 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("undo:inverse-refused:scripts/props/session.ts", async () => {
  const r = await session({
  "seed": 9,
  "steps": 200,
  "shape": "batch",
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
        "type": "batch_edits",
        "commands": [
          {
            "type": "create_phase",
            "phaseId": "f",
            "name": "x"
          },
          {
            "type": "set_element_phases",
            "ids": [
              "w"
            ],
            "phaseCreated": "f"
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

## Repro · unwind-inverse-refused

Seed 9 · 3 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("unwind:inverse-refused:scripts/props/session.ts", async () => {
  const r = await session({
  "seed": 9,
  "steps": 200,
  "shape": "batch",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "unwind",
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
        "type": "batch_edits",
        "commands": [
          {
            "type": "create_phase",
            "phaseId": "f",
            "name": "x"
          },
          {
            "type": "set_element_phases",
            "ids": [
              "w"
            ],
            "phaseCreated": "f"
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
