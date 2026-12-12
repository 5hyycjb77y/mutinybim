# Undo leaves a wall on a nonexistent level

Base d6c8f8a9ba8878a4e415027ba2e4656dd1da8fc6 · Node v24.24.0 · Tested tree 320e5b773db9527d57960a2a73766b13c3e0bdc6

**Ran** · Real behaviour defect · Fixed on codex/props-fix-level at 4ae8e348. Red first, 54 tests green, seeds 10–12 passed.

Create a level and a wall on it, then undo the level. Only the wall remains. The dependency check reads holder kinds after removing the level.

Source review · packages/bim-kernel/src/part-commands.ts:340–354,1296–1307

**Design** · Read kinds from the original elements and count users on the restored draft. The same-batch control must still undo.

## Repro · references-dangling-level

Seed 11 · 3 steps · reduction completed

Paste into scripts/props as a Jest test. A merge step calls the complete in-memory fixture in merge.ts.

```ts
/** @jest-environment node */
import { session } from "./session";
it("references:dangling-level:scripts/props/session.ts", async () => {
  const r = await session({
  "seed": 11,
  "steps": 200,
  "shape": "level",
  "showcase": false,
  "ifc": false,
  "every": 1,
  "only": "references",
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
        "type": "undo",
        "revision": 1
      }
    }
  ]
});
  expect(r.failures).toEqual([]);
});

```
